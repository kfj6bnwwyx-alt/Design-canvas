import { useEffect, useMemo, useRef, useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { type TokenChange, tokenEdit, tokenEdits, tokenNameOf, tokenValueOf } from '../model/tokenEdits.ts';
import { pointsAt, tokenTexts, typedValue } from '../model/tokenRefs.ts';
import { declaredInForce, scopeOf } from '../model/tokenScopes.ts';
import { tokenStart } from '../model/tokenStart.ts';
import type { PartReport } from '../shared/partTokens.ts';
import type { LiveToken } from '../shared/tokens.ts';
import { type TokenDeclaration, tokenElementId, tokenValueProblem } from '../shared/tokens.ts';
import { declaredInFiles } from './declaredApi.ts';
import { addTo, kindProblem, nameProblem, type TokenHome } from './newToken.ts';
import { mergeParts } from './partRows.ts';
import { ReadPacer } from './readPacer.ts';
import { mergeLive, screensToRead, type TokenRow, tokenRows } from './tokenRows.ts';
import { useLatest } from './useLatest.ts';

interface Options {
  frames: FrameModel[];
  connected: Record<string, boolean>;
  edits: TrackedEdit[];
  /** Where each token is declared in the project (the context layer's `tokenFiles`). */
  declaredIn: Record<string, string[]>;
  /** What a screen reports its tokens as; null when it doesn't answer. */
  read: (frameId: string) => Promise<LiveToken[] | null>;
  /** How many tokens the page declares past what a read keeps; 0 when it left none out. */
  omitted: number;
  /** The hosts of stylesheets the page couldn't read. */
  unreadable?: string[];
  /** What each screen's page declares on part of itself, by the screen's id. */
  parts?: Record<string, PartReport>;
  /** Whether a screen's page declares a token, or hasn't said. */
  declaredOn?: (frameId: string, name: string) => boolean;
  /** Change a token's value: previewed everywhere and recorded as its edit. */
  change: (change: TokenChange) => void;
  /** Discard a token's edit (and take it back from Claude if it was sent). */
  discard: (elementId: string) => void;
  /** The edits (by their `elementId`) that have been verified: the page declares what they asked for, so the next change starts from the page. */
  verified: ReadonlySet<string>;
  /** Changes whenever a token edit's state changes (its status, being in the source), so the page is read again. */
  stateKey: string;
  /** Ask a screen to say, or stop saying, when its page's root changes its class or attributes (`follow-root`). */
  followRoot?: (frameId: string, on: boolean) => void;
  /** The project's Tailwind, and whether it has Sass variables: what a new token is named by and said of. */
  tailwind?: 3 | 4;
  sass?: boolean;
  /** The screens show a deployed site, which this project's stylesheets don't describe. */
  deployed?: boolean;
  /** Where the project's stylesheets declare a token now. */
  stylesheets?: (name: string) => Promise<TokenDeclaration[] | null>;
}

export interface TokensApi {
  /** Every token the page declares, with the board's edits laid over. */
  rows: TokenRow[];
  /** How many tokens the page declares that the panel doesn't list. */
  omitted: number;
  /** The hosts of stylesheets the page couldn't read, whose tokens aren't listed. */
  unreadable: string[];
  /** The tokens declared on part of the page: to be read, never among `rows`, so no field, reference or edit takes one. */
  parts: PartReport;
  /** The page has been read at least once. */
  loaded: boolean;
  /** Whether a screen's page declares a token; true of any while that page hasn't said what it declares. */
  declaredOn: (frameId: string, name: string) => boolean;
  /** Read one screen's tokens again, for what its page declares; a second ask while one is out is dropped. */
  readAgain: (frameId: string) => void;
  /** Read the page's tokens again. */
  refresh: () => void;
  /** Set a token's value, where a typed `--other` or `var(--other)` makes it point at that token. The reason when that can't be done. */
  set: (name: string, value: string) => string | null;
  /** Take a token back to what the page has. */
  reset: (name: string) => void;
  /** The panel shows from now until the returned function is called: the screens read tell it when their root changes. */
  follow: () => () => void;
  /** A screen said its page's root changed: read again, paced, while the panel follows. */
  rootChanged: () => void;
  /**
   * Add a colour token the project doesn't have, as an edit. `then` is called as it is recorded, in the same turn.
   * Nothing is recorded where `wanted` says no by the time the stylesheets have answered (the form was closed). The
   * reason when the name can't be used.
   */
  add: (name: string, value: string, then?: () => void, wanted?: () => boolean) => Promise<string | null>;
  /** What a new token is named and written by. */
  home: TokenHome;
  /** The tokens with a waiting edit. */
  taken: ReadonlySet<string>;
}

const NONE: Record<string, PartReport> = {};

/** Why the declaration written can't stand: a pointer from numbers to a whole colour, or the other way. */
function kindOfPointer(name: string, to: string, rows: readonly TokenRow[]): string | null {
  const target = pointsAt(to);
  return target ? kindProblem(name, target, rows) : null;
}

/** Why the name can't be used, going by where the stylesheets declare it. */
function takenIn(name: string, found: readonly TokenDeclaration[]): string {
  const [first] = found;
  if (found.some((d) => !d.where)) return `There is already a token called ${name}.`;
  return `${name} is already declared in ${first.where} (${first.file}).`;
}

/**
 * The tokens of the page on the board: read from the live screens when one connects and when a token edit's state
 * changes (Claude applied it, it was discarded), and on `refresh`, then shown with the board's edits laid over.
 */
export function useTokens({
  frames,
  connected,
  edits,
  declaredIn,
  read,
  omitted,
  unreadable = [],
  parts = NONE,
  change,
  discard,
  verified,
  stateKey,
  followRoot = () => {},
  tailwind,
  sass,
  stylesheets = declaredInFiles,
  deployed,
  declaredOn = () => true,
}: Options): TokensApi {
  const [live, setLive] = useState<LiveToken[] | null>(null);
  const [again, setAgain] = useState(0);
  // The state the screens were read in: a read older than the edits' last change shows the page as it was.
  const [readAt, setReadAt] = useState<string | null>(null);
  const ids = screensToRead(frames, connected).join(',');
  const [following, setFollowing] = useState(0);
  const followingNow = useRef(0);
  followingNow.current = following;
  const pacer = useRef<ReadPacer | null>(null);
  pacer.current ??= new ReadPacer(() => setAgain((n) => n + 1));

  // biome-ignore lint/correctness/useExhaustiveDependencies: `followRoot` only sends
  useEffect(() => {
    if (!following || !ids) return;
    const list = ids.split(',');
    for (const id of list) followRoot(id, true);
    return () => {
      for (const id of list) followRoot(id, false);
      pacer.current?.cancel();
    };
  }, [following, ids]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` reads what it needs through the bridge
  useEffect(() => {
    if (!ids) return;
    let current = true;
    Promise.all(ids.split(',').map(read)).then((reports) => {
      if (!current) return;
      const answered = reports.filter((r): r is LiveToken[] => r !== null);
      if (!answered.length) return;
      setLive(mergeLive(answered));
      setReadAt(stateKey);
    });
    return () => {
      current = false;
    };
  }, [ids, stateKey, again]);

  const asking = useRef(new Set<string>());
  const readAgain = (frameId: string) => {
    if (asking.current.has(frameId)) return;
    asking.current.add(frameId);
    void read(frameId).finally(() => asking.current.delete(frameId));
  };

  // Of the screens the list is read from, so one taken off the board, or only checked for an edit, leaves nothing behind.
  const partsHere = useMemo(() => mergeParts(ids.split(',').flatMap((id) => parts[id] ?? [])), [ids, parts]);
  const rows = useMemo(() => tokenRows(live ?? [], edits), [live, edits]);
  const shown = rows.map((r) =>
    r.added && verified.has(tokenElementId(r.name))
      ? { ...r, added: undefined, uses: undefined, pointedBy: undefined, previewed: true as const }
      : r,
  );
  const home: TokenHome = { rows: shown, files: declaredIn, tailwind, sass, parts: partsHere.list };
  const taken = new Set(tokenEdits(edits).flatMap((t) => tokenNameOf(t) ?? []));
  // The answer from the stylesheets takes a moment: what is added then goes by the board as it is by then.
  const latest = useLatest({ home, taken, change });
  return {
    add: async (name, value, then, wanted = () => true) => {
      const refused = () => tokenValueProblem(value) ?? nameProblem(name, latest.current.home, latest.current.taken);
      const why = refused();
      if (why) return why;
      const found = deployed ? null : await stylesheets(name);
      if (!wanted()) return null;
      if (found?.length) return takenIn(name, found);
      const late = refused();
      if (late) return late;
      const file = addTo(latest.current.home);
      latest.current.change({ name, from: '', to: value, added: true, ...(file && { declaredIn: [file] }) });
      then?.();
      return null;
    },
    home,
    taken,
    rows: shown,
    omitted,
    unreadable,
    parts: partsHere,
    loaded: live !== null,
    declaredOn,
    readAgain,
    refresh: () => setAgain((n) => n + 1),
    set: (name, value) => {
      const row = rows.find((r) => r.name === name);
      // A value that couldn't stay one declaration is never recorded, whatever field it came from.
      if (!row || tokenValueProblem(value)) return null;
      const typed = typedValue(name, value.trim(), tokenTexts(live ?? [], edits));
      const wrong = 'problem' in typed ? typed.problem : kindOfPointer(name, typed.to, rows);
      if ('problem' in typed || wrong) return wrong;
      const seen = live?.find((t) => t.name === name);
      // The declaration in force in the screens is the one that is changed: a theme's, while the theme applies.
      const selector = scopeOf(seen);
      const key = tokenElementId(name, selector);
      const last = tokenEdit(edits, name, selector);
      // Told what the declaration says where the page could say, and what it computed to as well.
      const { from, computed } = tokenStart({
        seen,
        declaration: seen && declaredInForce(seen),
        original: row.original,
        verifiedTo: verified.has(key) && last ? tokenValueOf(last) : undefined,
        verifiedValue: row.value,
        fresh: readAt === stateKey,
      });
      change({
        name,
        ...(selector && { selector }),
        ...(row.media && { media: row.media }),
        from,
        computed,
        to: typed.to,
        declaredIn: declaredIn[name],
        restart: verified.has(key),
      });
      return null;
    },
    reset: (name) => discard(tokenElementId(name, rows.find((r) => r.name === name)?.scope)),
    follow: () => {
      setFollowing((n) => n + 1);
      return () => setFollowing((n) => n - 1);
    },
    rootChanged: () => {
      if (followingNow.current) pacer.current?.poke();
    },
  };
}
