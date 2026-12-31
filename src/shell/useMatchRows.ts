// The matches Show similar has on the board, read from each screen's page for the form that makes a component of them.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import { MAX_READ_MATCHES, type MatchRead } from '../shared/makeComponent.ts';
import { pageKey } from '../shared/paths.ts';
import type { Inspectors } from './bridge.ts';
import { type MatchRow, matchKey, matchRows } from './makeForm.ts';
import { MatchReader } from './matchReader.ts';
import type { askMatches, MatchesRead } from './matchReads.ts';
import { pageLoads } from './pageLoads.ts';
import { similarCounts } from './similarCounts.ts';
import type { SimilarApi } from './useSimilar.ts';

/** How long after the counts change the screens are read, in ms: they come one after another. */
export const READ_AFTER = 150;

const NO_READS: ReadonlyMap<string, MatchesRead | null> = new Map();

interface Sources {
  similar: SimilarApi;
  frames: readonly FrameModel[];
  inspectors: Pick<Inspectors, 'send'>;
}

/** A screen that shows the app's page as it is: not a draft, nor a version with edits of its own. */
export const isPlain = (f: FrameModel | undefined): f is FrameModel => !!f && !f.variant && draftSlug(f.path) === null;

/** What a screen's matches hang on: what it said of them, its page having loaded, and which of its page are left out. */
const keyOf = (f: FrameModel, out: SimilarApi['out']): string =>
  JSON.stringify([
    similarCounts.said(f.id),
    pageLoads.count(f.id),
    out.filter((t) => pageKey(t.page) === pageKey(f.path)).map((t) => t.selector),
  ]);

/** The plain screens by what is wanted of them: read, or left as they are while they count again. */
function sorted(frames: readonly FrameModel[], list: SimilarApi['list'], own: string | undefined) {
  const wanted: FrameModel[] = [];
  const recounting: FrameModel[] = [];
  const quiet: FrameModel[] = [];
  for (const f of frames.filter(isPlain)) {
    const c = list.find((one) => one.frameId === f.id);
    if (c?.count || (f.id === own && c && c.state !== 'counting')) wanted.push(f);
    else if (c?.state === 'counting') recounting.push(f);
    else if (c?.state === 'unknown') quiet.push(f);
  }
  return { wanted, recounting, quiet };
}

/** What each screen of the app has that is alike, one read again only when what it said of them has changed. */
export function useMatchReads(on: boolean, { similar, frames, inspectors }: Sources, ask: typeof askMatches) {
  /** A screen that stayed silent has null, and whatever it said before stands. */
  const [reads, setReads] = useState<ReadonlyMap<string, MatchesRead | null>>(NO_READS);
  const seen = useRef(new Map<string, MatchRead>());
  const reader = useRef<MatchReader | null>(null);
  const { version, list, out } = similar;
  const own = similarCounts.subject()?.frameId;
  const sort = sorted(frames, list, own);
  const latest = useRef({ sort, inspectors, out });
  latest.current = { sort, inspectors, out };
  // biome-ignore lint/correctness/useExhaustiveDependencies: a reader for as long as the form is open
  useEffect(() => {
    if (!on) return;
    const mine = new MatchReader(
      (id) => ask(latest.current.inspectors, id),
      (id, read) => setReads((had) => new Map(had).set(id, read ?? had.get(id) ?? null)),
    );
    reader.current = mine;
    return () => {
      mine.stop();
      seen.current.clear();
      setReads(NO_READS);
    };
  }, [on]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` says when to look again
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => {
      const { wanted, recounting } = latest.current.sort;
      const stay = new Set([...wanted, ...recounting].map((f) => f.id));
      setReads((had) =>
        [...had.keys()].every((id) => stay.has(id)) ? had : new Map([...had].filter(([id]) => stay.has(id))),
      );
      reader.current?.want(
        wanted.map((f) => ({ id: f.id, key: keyOf(f, latest.current.out) })),
        stay,
      );
    }, READ_AFTER);
    return () => clearTimeout(timer);
  }, [on, version, list]);
  const { wanted, recounting, quiet } = sort;
  const answered = new Map([...reads].filter((r): r is [string, MatchesRead] => r[1] !== null));
  const unread = [...wanted, ...recounting].filter((f) => !answered.has(f.id));
  return {
    reads: answered,
    seen: seen.current,
    /** Screens whose matches, if any, aren't known. */
    unanswered: new Set([...unread, ...quiet].map((f) => f.id)).size,
    /** The screen with the selected element has been asked, whatever it said. */
    isOwnAsked: !!own && reads.has(own),
  };
}

/** The matches on the board and those taken out, in the order they were first seen. */
export function useMatchRows(
  { reads, seen }: Pick<ReturnType<typeof useMatchReads>, 'reads' | 'seen'>,
  similar: SimilarApi,
) {
  const subject = similarCounts.subject();
  return useMemo(() => {
    const now = [...reads.values()].flatMap((r) => r.matches.filter((m) => m !== null));
    for (const m of now) seen.set(matchKey(m), m);
    const kept = new Set([...now, ...similar.out].map(matchKey));
    const own = subject ?? { page: '', selector: '' };
    return matchRows(
      [...seen].filter(([key]) => kept.has(key)).map(([, m]) => m),
      similar.out,
      own,
    );
  }, [reads, seen, similar.out, subject]);
}

/** How many there are in all, each page once, where a screen has more than it was read for. */
export function moreText(reads: ReadonlyMap<string, MatchesRead>, rows: number): string | null {
  const unread = Math.max(0, ...[...reads.values()].map((r) => (r.count ?? 0) - r.matches.length));
  if (!unread && rows <= MAX_READ_MATCHES) return null;
  return `There are more. ${MAX_READ_MATCHES} at most are replaced at once.`;
}

/** What to look at in each screen again: the matches chosen, by what finds them there. */
export function planOf(reads: ReadonlyMap<string, MatchesRead>, chosen: readonly MatchRow[]) {
  const keys = new Set(chosen.map((r) => r.key));
  return [...reads].map(([frameId, { matches }]) => ({
    frameId,
    refs: matches.filter((m) => m !== null).filter((m) => keys.has(matchKey(m))),
  }));
}
