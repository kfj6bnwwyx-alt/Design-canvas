import { useEffect, useRef, useState } from 'react';
import { ADDED_UNUSED, addedVerdict, pageFindings, pageProblems } from '../model/addedCheck.ts';
import type { FrameModel } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import { type SendState, sendState } from '../model/editSending.ts';
import { isTokenTracked, type TrackedEdit } from '../model/edits.ts';
import {
  afterReload,
  type Finding,
  failureReason,
  loadsOf,
  type Pages,
  type Seen,
  toReload,
} from '../model/reloadForCheck.ts';
import { tokenNameOf } from '../model/tokenEdits.ts';
import { NO_SCREEN_TO_CHECK, tokenDifferences, tokenPlan, tokenWant } from '../model/tokenVerify.ts';
import type { Edit, EditStatus } from '../shared/edit.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import type { LiveToken, TokenDeclaration } from '../shared/tokens.ts';
import type { Inspectors } from './bridge.ts';
import { declaredInFiles } from './declaredApi.ts';
import { DeployLooks, LOOK_FOR } from './deployWait.ts';
import { HeldChecks } from './heldChecks.ts';
import { DEPLOYED_OTHERS } from './otherInstances.ts';
import { graceOver, type SiblingsSaid, siblingAsk, siblingsSaid, worthReload } from './siblingChecks.ts';
import { useHeldLooks } from './useHeldLooks.ts';
import { useLatest } from './useLatest.ts';
import { useOtherInstances } from './useOtherInstances.ts';
import { useRequests } from './useRequests.ts';
import type { Shadowed } from './variantOverride.ts';
import { verdictOf } from './verdict.ts';
import { type Check, differences, notFoundOn, plan } from './verify.ts';

/** How long to keep re-measuring while the app reloads (HMR, or a full reload). */
const VERIFY_FOR = 10_000;
const RETRY_EVERY = 500;
/** A measure request the page never answers (it was reloading) counts as not found. */
const MEASURE_TIMEOUT = 1500;

type Measured = Extract<InspectorMessage, { type: 'measured' }>;

interface Options {
  edits: TrackedEdit[];
  sent: Record<string, Edit>;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
  setStatus: (id: string, status: EditStatus, reason?: string) => Promise<unknown>;
  /** Drop an element's previews everywhere, so the measurement sees the source's styles. */
  clearPreview: (t: TrackedEdit) => void;
  /** Put an element's previews back (verification failed: show what was asked for again). */
  restorePreview: (t: TrackedEdit) => void;
  /** What a screen reports its tokens as now; null when it doesn't answer. */
  readTokens: (frameId: string) => Promise<LiveToken[] | null>;
  /** Whether this screen's page has been seen to declare the token: only those are checked. */
  declares: (frame: FrameModel, name: string) => boolean;
  /** Changes when a page is seen to declare something new, so an edit waiting for a screen looks again. */
  learned: number;
  /**
   * What may be done to a screen's page: one that never loaded again since the edit was applied (a static file server,
   * no live reload) is reloaded once before the edit fails. Without it nothing is reloaded and nothing said.
   */
  pages?: Pages;
  /** Which addresses are one page for edits: another one of the edit's route can verify it, never fail it. */
  routes?: EditPages;
  /** Which screens show a variant's class where a change is to the base class's: the change is looked for in the others. */
  shadowed?: Shadowed;
  /** Whether a class is under a variant only the page can tell is in force (`dark:`, `hover:`). */
  stateVariant?: (cls: string) => boolean;
  /** The screens show a deployed site: an edit they don't show yet waits for a deploy, and never fails for it. */
  deployed?: boolean;
  /** Where the project's stylesheets declare a token, for a new one no open page uses. */
  stylesheets?: (name: string) => Promise<TokenDeclaration[] | null>;
}

type Measure = (frameId: string, t: TrackedEdit, want: Check['expected']) => Promise<Measured | null>;

/** What's wrong in the screens right now: how a kind of edit is read back from them. */
type Probe = (t: TrackedEdit, checks: Check[]) => Promise<Finding[]>;

/** A token edit's screens each say what they compute the token to, and are compared with what was asked for. */
async function tokenProblemsNow(
  t: TrackedEdit,
  checks: Check[],
  readTokens: Options['readTokens'],
): Promise<Finding[]> {
  const asked = tokenWant(t);
  if (!asked) return [];
  const found: Finding[] = [];
  for (const { frameId } of checks) {
    const read = await readTokens(frameId);
    const problems = read
      ? tokenDifferences(asked.name, asked.want, read, asked.selector)
      : [`${asked.name}: a screen didn't answer`];
    found.push(...problems.map((problem) => ({ frameId, problem })));
  }
  return found;
}

/** The connected screens of the board, each asked for its tokens, and what that says of a new one. */
async function addedProblemsNow(
  t: TrackedEdit,
  { frames, connected }: Options,
  readTokens: Options['readTokens'],
): Promise<Finding[]> {
  const asked = tokenWant(t);
  if (!asked) return [];
  const reads = [];
  for (const { id } of frames.filter((f) => connected[f.id])) reads.push({ frameId: id, got: await readTokens(id) });
  return pageFindings(asked, reads);
}

/**
 * A token the project didn't have: the pages that declare it decide, else its stylesheets. `wait` holds the edit
 * Applied where neither can say.
 */
async function concludeAdded(
  t: TrackedEdit,
  settled: Settled,
  latest: { current: Options },
  wait: (reason: string) => void,
): Promise<void> {
  const asked = tokenWant(t);
  if (!asked) return;
  const page = pageProblems(settled.found);
  const { stylesheets = declaredInFiles } = latest.current;
  const verdict = addedVerdict(asked, page, page ? null : await stylesheets(asked.name));
  // The stylesheets take a moment to come: the edit may have moved on meanwhile.
  const now = latest.current.edits.find((e) => e.edit.id === t.edit.id);
  if (!now || sendState(now, latest.current.sent[t.edit.id]) !== 'applied') {
    if (now) latest.current.restorePreview(now);
    return;
  }
  if (verdict.kind === 'verified') {
    await latest.current.setStatus(t.edit.id, 'verified', verdict.reason);
    // No page has it, so the preview is all that shows it where a field is given it.
    if (verdict.reason === ADDED_UNUSED) latest.current.restorePreview(t);
    return;
  }
  latest.current.restorePreview(t);
  if (verdict.kind === 'wait') return wait(verdict.reason ?? NO_SCREEN_TO_CHECK);
  const reason = page ? failureReason(page, outcomeOf(settled)) : verdict.reason;
  await latest.current.setStatus(t.edit.id, 'failed', reason);
}

const outcomeOf = ({ reloaded, kept, updated, hot }: Settled) => ({
  reloaded: reloaded.length > 0,
  kept: kept.length > 0,
  updated: updated.length > 0,
  hot: hot.length > 0,
});

/** What one screen shows of a check: what differs, and which of it a class under a variant holds there. */
function screenFindings(
  t: TrackedEdit,
  { frameId, expected, sibling }: Check,
  m: Measured | null,
  stateVariant: Options['stateVariant'],
): Finding[] {
  const at = sibling === undefined ? {} : { sibling };
  if (!m?.found) {
    const problem = notFoundOn(sibling ?? t.edit.element?.page);
    return [{ frameId, problem, ...at, ...(m && { missing: true as const }) }];
  }
  return (Object.keys(expected) as (keyof Check['expected'])[]).flatMap((prop) => {
    const cls = m.variantSet?.[prop];
    const hidden = !!cls && !!stateVariant?.(cls);
    const problems = differences({ [prop]: expected[prop] }, m.styles, m.wanted);
    return problems.map((problem) => ({
      frameId,
      problem,
      ...at,
      prop,
      got: m.styles[prop],
      ...(hidden && { hidden }),
    }));
  });
}

/** What's wrong in the screens right now, measured one after the other. */
async function problemsNow(
  t: TrackedEdit,
  checks: Check[],
  measure: Measure,
  stateVariant: Options['stateVariant'],
): Promise<Finding[]> {
  const found: Finding[] = [];
  for (const check of checks) {
    const m = await measure(check.frameId, t, check.expected);
    found.push(...screenFindings(t, check, m, stateVariant));
  }
  return found;
}

/**
 * Measure until the styles match or `done` says time is up, and return what's still wrong. Null if the edit moved on
 * meanwhile: resent, withdrawn, discarded, or changed locally (then what's on screen is no longer what Claude applied).
 */
async function lookUntil(
  t: TrackedEdit,
  checks: Check[],
  probe: Probe,
  latest: { current: Options },
  done: (found: Finding[]) => boolean,
): Promise<Finding[] | null> {
  const id = t.edit.id;
  for (;;) {
    const found = await probe(t, checks);
    const now = latest.current.edits.find((e) => e.edit.id === id);
    if (!now || sendState(now, latest.current.sent[id]) !== 'applied') {
      // Checking took its preview away, and it's still an edit that isn't in the source.
      if (now) latest.current.restorePreview(now);
      return null;
    }
    if (!found.length || done(found)) return found;
    await new Promise((r) => setTimeout(r, RETRY_EVERY));
  }
}

/** What's still wrong once the check is over, and whether a page was reloaded for it or left alone. */
interface Settled {
  found: Finding[];
  /** What was wrong before a page was reloaded for the check. */
  before: Finding[];
  reloaded: string[];
  kept: string[];
  updated: string[];
  hot: string[];
}

/**
 * Look for `VERIFY_FOR` ms. If something is still wrong in a screen whose page hasn't loaded since the check began,
 * reload it once (unless someone is using it) and look again after it has loaded: with no live reload it never would.
 */
async function problemsOnceSettled(
  t: TrackedEdit,
  checks: Check[],
  probe: Probe,
  latest: { current: Options },
  mayReload: boolean,
): Promise<Settled | null> {
  const pages = mayReload ? latest.current.pages : undefined;
  const since = pages
    ? loadsOf(
        checks.map((c) => c.frameId),
        pages,
      )
    : new Map<string, Seen>();
  const until = Date.now() + VERIFY_FOR;
  const landed = graceOver(checks);
  const first = await lookUntil(t, checks, probe, latest, (found) => landed(found) || Date.now() > until);
  if (!first?.length || !pages) return first && settledAs(first);
  // An adopted sheet replaced is announced by nothing: the screens are asked to look before one is taken to have had no update.
  await pages.refresh?.([...new Set(first.map((f) => f.frameId))]);
  // A value a variant's class holds is there whatever the page loaded: no reason to reload it. A screen on another
  // address of the route is loaded again for an old value as any is, but not for an element its record may not have.
  const wrong = first.filter(worthReload);
  const { reload, ...left } = toReload(wrong, since, pages, latest.current.sent[t.edit.id]?.sentAt);
  if (!reload.length) return { ...settledAs(first), ...left };
  for (const frameId of reload) pages.reload(frameId);
  const again = await lookUntil(t, checks, probe, latest, afterReload(reload, since, pages));
  return again && { found: again, before: first, reloaded: reload, ...left };
}

/** Nothing reloaded, kept or updated: what was found is what there is. */
const settledAs = (found: Finding[]): Settled => ({
  found,
  before: found,
  reloaded: [],
  kept: [],
  updated: [],
  hot: [],
});

/**
 * A token edit is read back in every connected screen that declares it; there is nothing to say about what each should
 * show, only the token. A new one is looked for in every connected screen, and checked with none on the board; it
 * waits only while there are screens and none has arrived.
 */
function tokenChecks(t: TrackedEdit, { frames, connected, declares }: Options): Check[] | null {
  const name = tokenNameOf(t);
  if (name === null) return null;
  const added = !!t.edit.token?.added;
  const ids = tokenPlan(frames, connected, (f) => added || declares(f, name));
  if (!ids && added && !frames.length) return [];
  return ids?.map((frameId) => ({ frameId, expected: {} })) ?? null;
}

/** How long one read of a screen's tokens may stand in for another's: a round of checks, not the next one. */
const ROUND = 250;

interface SharedReads {
  read: Options['readTokens'];
  /** Drop what was read: a preview has just been taken off, so an earlier read still shows it. */
  forget: () => void;
}

/** A screen's tokens are read once for every token edit that wants them in a round, not once for each. */
export function sharedReads(readTokens: Options['readTokens'], now = () => Date.now()): SharedReads {
  const taken = new Map<string, { at: number; read: Promise<LiveToken[] | null> }>();
  return {
    forget: () => taken.clear(),
    read: (frameId) => {
      const was = taken.get(frameId);
      if (was && now() - was.at < ROUND) return was.read;
      const read = readTokens(frameId);
      taken.set(frameId, { at: now(), read });
      return read;
    },
  };
}

export interface Verification {
  /** Hand on an inspector's `measured` reply. */
  answered: (msg: Measured) => void;
  /** Why an applied edit was looked for and left Applied, for its row. */
  heldReason: (id: string) => string | undefined;
  /** What the last check of an edit saw on the other addresses of its route. */
  siblings: (id: string) => SiblingsSaid | undefined;
  /** Whether that reason is that the element is gone. */
  elementGone: (id: string) => boolean;
}

/**
 * Verify edits Claude marked applied: clear their previews, re-measure the
 * element in every screen that can show the change until the styles match or
 * time runs out, then report `verified` or `failed` with the difference. An
 * edit whose page isn't on any screen waits until one shows it.
 */
export function useVerification(opts: Options): Verification {
  const latest = useLatest(opts);
  const running = useRef(new Set<string>());
  const requests = useRequests<Measured>('m', MEASURE_TIMEOUT);
  const [looks] = useState(() => new DeployLooks((frameId) => latest.current.pages?.loads(frameId) ?? 0));
  const [held] = useState(() => new HeldChecks((frameId) => latest.current.pages?.loads(frameId) ?? 0));
  /** Moves as an edit is held or let go, to look at the list again. */
  const [turn, setTurn] = useState(0);
  const [said] = useState(() => new Map<string, SiblingsSaid>());
  const [reads] = useState(() => sharedReads((frameId) => latest.current.readTokens(frameId)));
  const others = useOtherInstances(opts, latest);

  const measure = (frameId: string, t: TrackedEdit, want: Check['expected']) => {
    if (!t.edit.element) return Promise.resolve(null);
    const { selector, text, html } = t.edit.element;
    const { frames, inspectors, routes = NO_ROUTES } = latest.current;
    const at = siblingAsk(t, frames.find((f) => f.id === frameId)?.path, routes);
    return requests.ask((requestId) =>
      inspectors.send(frameId, { type: 'measure', requestId, selector, text, html, want, ...at }),
    );
  };

  const expectedIn = (checks: Check[]) =>
    checks.reduce((n, c) => (c.sibling === undefined ? n + Object.keys(c.expected).length : n), 0);

  /** Remember what the other addresses of its route showed, for the edit's row. */
  const note = (t: TrackedEdit, checks: Check[], found: Finding[]) => {
    const seen = siblingsSaid(checks, found);
    if (seen) said.set(t.edit.id, seen);
    else said.delete(t.edit.id);
  };

  /** Leave the edit Applied, saying why, until something that could change the answer does. */
  const hold = (t: TrackedEdit, checks: Check[], reason: string, missing: boolean) => {
    held.hold(t.edit.id, t.edit.changes, checks, reason, missing);
    setTurn((n) => n + 1);
  };

  const verifyAdded = async (t: TrackedEdit, checks: Check[], probe: Probe) => {
    const looked = await problemsOnceSettled(t, checks, probe, latest, !held.reloadedBefore(t.edit.id));
    if (!looked) return;
    // It may be held for good, not found: a later load is then looked at as it is, with no reload of the canvas's own.
    if (looked.reloaded.length) held.reloaded(t.edit.id);
    await concludeAdded(t, looked, latest, (reason) => hold(t, checks, reason, false));
  };

  const verify = async (t: TrackedEdit, checks: Check[]) => {
    latest.current.clearPreview(t);
    reads.forget();
    const probe = probeFor(t);
    if (latest.current.deployed) return lookAtDeployed(t, checks, probe);
    if (t.edit.token?.added) return verifyAdded(t, checks, probe);
    const again = held.reloadedBefore(t.edit.id);
    const settled = await problemsOnceSettled(t, checks, probe, latest, !again);
    if (!settled) return;
    note(t, checks, settled.found);
    const verdict = verdictOf({
      ...settled,
      checks,
      expected: expectedIn(checks),
      departed: departedFor(t, checks),
      updated: updatedFor(t, checks),
    });
    if (verdict.kind === 'held') return hold(t, checks, verdict.reason, verdict.missing);
    if (verdict.kind === 'verified') return verified(t);
    latest.current.restorePreview(t);
    // What was done to the pages at its own address: those of the others have no part in why it failed.
    const own = (ids: string[]) => ids.some((id) => checks.some((c) => c.frameId === id && c.sibling === undefined));
    const outcome = {
      reloaded: again || own(settled.reloaded),
      kept: own(settled.kept),
      updated: own(settled.updated),
      hot: own(settled.hot),
    };
    await latest.current.setStatus(t.edit.id, 'failed', failureReason(verdict.problems, outcome));
  };

  /** It landed where it was made: a change to a component is looked for on its other instances too. */
  const verified = async (t: TrackedEdit) => {
    const said = await others(t);
    // It may have moved on while they were read.
    const now = latest.current.edits.find((e) => e.edit.id === t.edit.id);
    if (!now || sendState(now, latest.current.sent[t.edit.id]) !== 'applied') return;
    if (said.failed === undefined) return void (await passed(t, said.note));
    latest.current.restorePreview(t);
    await latest.current.setStatus(t.edit.id, 'failed', said.failed);
  };

  /** Verified. The row shows one of the two, so what is said of the others is added to Claude's own note. */
  const passed = (t: TrackedEdit, said: string | undefined) => {
    const note = said && [latest.current.sent[t.edit.id]?.note, said].filter(Boolean).join(' · ');
    return latest.current.setStatus(t.edit.id, 'verified', note);
  };

  const probeFor = (t: TrackedEdit): Probe => {
    if (t.edit.token?.added) return (edit) => addedProblemsNow(edit, latest.current, reads.read);
    if (isTokenTracked(t)) return (edit, found) => tokenProblemsNow(edit, found, reads.read);
    return (edit, found) => problemsNow(edit, found, measure, latest.current.stateVariant);
  };

  /** The screens whose page reloaded by itself after the apply with the edit's element on it. */
  const departedFor = (t: TrackedEdit, checks: Check[]) => {
    const sentAt = latest.current.sent[t.edit.id]?.sentAt;
    const leftWith = latest.current.pages?.leftWith;
    if (sentAt === undefined || !leftWith) return [];
    return checks.map((c) => c.frameId).filter((frameId) => leftWith(frameId, t.elementId, sentAt));
  };

  /** The screens that took an update of the code since the send, for an element that was in a dialog or menu. */
  const updatedFor = (t: TrackedEdit, checks: Check[]) => {
    const sentAt = latest.current.sent[t.edit.id]?.sentAt;
    const tookUpdate = latest.current.pages?.tookUpdate;
    if (sentAt === undefined || !t.inLayer || !tookUpdate) return [];
    return checks.map((c) => c.frameId).filter((frameId) => tookUpdate(frameId, sentAt));
  };

  /** One look at a deployed site: verified if it shows the change, else left Applied with its preview back. */
  const lookAtDeployed = async (t: TrackedEdit, checks: Check[], probe: Probe) => {
    const until = Date.now() + LOOK_FOR;
    const found = await lookUntil(t, checks, probe, latest, () => Date.now() > until);
    if (!found) return;
    note(t, checks, found);
    const verdict = verdictOf({ found, checks, expected: expectedIn(checks), reloaded: [], before: found });
    if (verdict.kind === 'held' && !verdict.unshown) return hold(t, checks, verdict.reason, verdict.missing);
    if (verdict.kind !== 'verified') latest.current.restorePreview(t);
    else await passed(t, t.edit.componentReach && DEPLOYED_OTHERS);
  };

  /** An edit that isn't applied any more is held for nothing; what its last check saw stands while that is its answer. */
  const forget = (id: string, state: SendState) => {
    looks.forget(id);
    held.forget(id);
    if (state !== 'verified' && state !== 'failed') said.delete(id);
  };

  /** The screens to check an edit in now, or null: it isn't applied, is being checked, has none, or waits for a deploy. */
  const checksFor = (t: TrackedEdit): Check[] | null => {
    const id = t.edit.id;
    // Only when the local edit is exactly what Claude got: a change made since would be checked, not the applied one.
    const state = sendState(t, opts.sent[id]);
    if (state !== 'applied') {
      forget(id, state);
      return null;
    }
    if (running.current.has(id)) return null;
    const checks = isTokenTracked(t)
      ? tokenChecks(t, opts)
      : plan(t, opts.frames, opts.connected, opts.shadowed, opts.routes);
    if (!checks || held.holds(id, t.edit.changes, checks)) return null;
    return opts.deployed && !looks.due(id, checks) ? null : checks;
  };

  // Start on every edit that's newly applied and has screens to check in; others wait for one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: verify reads the latest options through a ref
  useEffect(() => {
    for (const t of opts.edits) {
      const id = t.edit.id;
      const checks = checksFor(t);
      if (!checks) continue;
      running.current.add(id);
      verify(t, checks)
        .catch((err: Error) => console.warn(`canvas: couldn't check edit ${id}: ${err.message}`))
        .finally(() => running.current.delete(id));
    }
  }, [opts.edits, opts.sent, opts.frames, opts.connected, opts.learned, opts.routes, turn]);

  // An element the check lost may be opened again: the screens are asked, and the edit is checked once one has it.
  useHeldLooks(opts.edits, held, latest, measure, () => setTurn((n) => n + 1));

  return {
    answered: requests.answered,
    heldReason: (id) => held.reason(id),
    siblings: (id) => said.get(id),
    elementGone: (id) => held.missing(id),
  };
}
