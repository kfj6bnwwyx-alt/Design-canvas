import { type RefObject, useEffect, useRef } from 'react';
import { deviceOf, type FrameModel } from './board.ts';
import type { Size } from './camera.ts';
import { codeChanges } from './codeChanges.ts';
import type { EditPages } from './editPages.ts';
import type { TrackedEdit } from './edits.ts';
import { GestureQuiet } from './gestureQuiet.ts';
import { instanceCounts } from './instanceCounts.ts';
import { pageModules } from './pageModules.ts';
import { placedInstances } from './placedInstances.ts';
import { type Candidate, planResting } from './resting.ts';
import { candidates, type Facts } from './restingCandidates.ts';
import { restTimes } from './restingFacts.ts';
import { editShows, screensNeedingPage } from './restingNeeds.ts';
import { screensToRefresh } from './restingRefresh.ts';
import { restingScreens } from './restingScreens.ts';
import { sharpener, sharpKey } from './restingSharpen.ts';
import { screenHover } from './screenHover.ts';
import { screenUse } from './screenUse.ts';
import { frameOfSelection, type Selection } from './selection.ts';
import { similarCounts } from './similarCounts.ts';
import { screensToCount } from './similarWaking.ts';
import { snapshotStore } from './snapshotStore.ts';
import { useLatest } from './useLatest.ts';
import { VerifiedClock } from './verifiedClock.ts';
import type { View } from './viewport.ts';

/** How often the board looks again at which screens may rest, in ms. Waking doesn't wait for it. */
const LOOK_EVERY = 2000;

interface Options {
  frames: readonly FrameModel[];
  sizes: Record<string, Size>;
  getView: () => View;
  viewport: RefObject<HTMLElement | null>;
  selection: Selection | null;
  edits: readonly TrackedEdit[];
  /** Which addresses are one page for edits. */
  pages: EditPages;
  /** Whether an edit is in the app's source and checked. */
  verified: (t: TrackedEdit) => boolean;
  /** What `verified` reads, so a look is made when an edit's standing changes. */
  sent: unknown;
  /** Screens Claude is working in. */
  working: Record<string, string | null>;
  layered: Record<string, boolean>;
  /** The screen a comment is being written or read on. */
  commentOn: string | null;
  /** Every screen stays live (the View menu). */
  keepLive: boolean;
  /** What Show similar knows has changed (its version): a screen at rest may be next to be woken and counted. */
  counting: number;
  /** Ask a live screen's page for a new snapshot even if it looks as it did. */
  snapshotAgain: (frameId: string) => void;
  /** A screen's live page has gone: it isn't connected any more. */
  pageLeaving: (frameId: string) => void;
  /** A screen has left the board, whatever took it off: deleted, undone, or gone from the file. */
  removed: (frameId: string) => void;
}

/** The latest of some times, those that are known; null when none is. */
function latest(times: (number | null)[]): number | null {
  const known = times.filter((t) => t !== null);
  return known.length ? Math.max(...known) : null;
}

/** The screens someone is using now: selected in, the pointer resting on, clicked into or pointed at in Interact, or a comment on. */
function inUse(o: Options): Set<string> {
  const using = new Set<string>();
  const selected = frameOfSelection(o.selection);
  for (const f of o.frames) {
    if (f.id === selected || f.id === screenHover.resting() || f.id === o.commentOn || screenUse.isIn(f.id))
      using.add(f.id);
  }
  return using;
}

/** What the board knows, for `candidates`. */
function factsOf(o: Options, clock: VerifiedClock): Facts {
  const stage = o.viewport.current?.getBoundingClientRect();
  return {
    frames: o.frames,
    sizes: o.sizes,
    view: o.getView(),
    stage: { width: stage?.width ?? 0, height: stage?.height ?? 0 },
    using: inUse(o),
    needsPage: screensNeedingPage({
      frames: o.frames,
      edits: o.edits,
      pages: o.pages,
      hasNone: (t, f) => placedInstances.hasNone(t, f),
      working: o.working,
      layered: o.layered,
      commentOn: o.commentOn,
      verifiedAt: clock.at,
      snapshotAt: (f) => snapshotStore.frame(f.path, deviceOf(f).width).snapshot?.takenAt ?? null,
    }),
    lastUsed: restingScreens.lastUsed,
    resting: (id) => restingScreens.showsSnapshot(id),
    waking: (id) => restingScreens.isWaking(id),
    touched: (id) => restingScreens.isTouched(id),
    loadedAt: (id) => restingScreens.loadedAt(id),
    wokeAt: (id) => restingScreens.wokeAt(id),
    staleSince: (f) => latest([snapshotStore.changes.at(f.path), codeAt(f.path)]),
    snapshotAt: (path, width) => snapshotStore.frame(path, width).snapshot?.takenAt ?? null,
  };
}

/** Remember when each screen was last used, and that Interact was used in one (its page isn't as it loaded). */
function noteUse(facts: Facts, now: number): void {
  const { lastUsed } = restingScreens;
  for (const f of facts.frames) {
    if (!lastUsed.has(f.id) || facts.using.has(f.id)) lastUsed.set(f.id, now);
    if (screenUse.isIn(f.id)) restingScreens.touched(f.id);
  }
}

/** Whether someone is dragging or panning the board. */
export const gestures = new GestureQuiet();

/** Whether the board can take pages loading: nobody is dragging or panning it, and the tab is in front. */
const calm = {
  moving: () => gestures.busy(),
  visible: () => document.visibilityState !== 'hidden',
  appUp: () => snapshotStore.isAppUp(),
};

/** When a project's file changed that may show in `path`, once its files have been still for a while (pageModules.ts). */
const codeAt = (path: string): number | null =>
  codeChanges.settledIn(Date.now(), (files) => pageModules.mayShow(files, path));

/** When the app's code may have changed under every snapshot: a live screen reloaded by the dev server, or the app coming back. */
function staleSince(): number | null {
  return latest([restingScreens.staleSince(), snapshotStore.cameBackAt()]);
}

/** Wake those a count is waiting for, and say whether any were. */
function wakeToCount(counts: typeof similarCounts | typeof instanceCounts, cands: Candidate[], now: number): boolean {
  const woken = screensToCount(cands, counts, calm);
  for (const id of woken) {
    counts.woke(id, now);
    restingScreens.wake(id, true);
  }
  return woken.length > 0;
}

/**
 * Those facts, with a screen woken to be counted (Show similar, or a component's instances) needing its page until it has
 * said its count, and a live one while instances are outlined in it. One at rest is woken for those in its turn.
 */
export function keepingCounted(facts: Facts, now: number): Facts {
  const outlined = (id: string) => instanceCounts.keeps(id) && !facts.resting(id);
  const counting = (id: string) => similarCounts.holds(id, now) || instanceCounts.holds(id, now) || outlined(id);
  const held = facts.frames.filter((f) => counting(f.id)).map((f) => f.id);
  return held.length ? { ...facts, needsPage: new Set([...facts.needsPage, ...held]) } : facts;
}

/**
 * Wake the screens at rest whose page has something to tell: its count for Show similar, or a new snapshot. A couple at
 * a time either way, so not both in one look: the next sees what this one woke.
 */
function wakeToTell(cands: Candidate[], now: number, o: Options): void {
  if (wakeToCount(similarCounts, cands, now) || wakeToCount(instanceCounts, cands, now)) return;
  const refresh = screensToRefresh(cands, staleSince(), calm);
  if (refresh.length > 0) codeChanges.woke(now);
  for (const id of refresh) restingScreens.wake(id, true);
  if (refresh.length === 0) for (const id of toSharpen(cands, now, o)) restingScreens.wake(id, true);
}

/** The resting screens looked at closely enough that their saved pictures are soft (restingSharpen.ts). */
function toSharpen(cands: Candidate[], now: number, o: Options): string[] {
  const key = (id: string) => {
    const f = o.frames.find((x) => x.id === id);
    return f ? sharpKey(f.path, deviceOf(f).width) : id;
  };
  const zoom = o.getView().z;
  return sharpener.plan(cands, { zoom, density: window.devicePixelRatio || 1, now, calm, keyOf: (c) => key(c.id) });
}

/** What a look remembers for the next. */
interface Looked {
  clock: VerifiedClock;
  /** The screens that were on the board. */
  frames: readonly FrameModel[];
}

/** Say which screens were on the board at the last look and aren't now. */
export function tellRemoved(
  before: readonly { id: string }[],
  now: readonly { id: string }[],
  removed: Options['removed'],
) {
  if (before === now) return;
  const here = new Set(now.map((f) => f.id));
  for (const { id } of before) if (!here.has(id)) removed(id);
}

/** One look at the board: who has left it, who has been using what, then who rests and who wakes. */
function look(o: Options, looked: Looked): void {
  const now = Date.now();
  const { clock } = looked;
  tellRemoved(looked.frames, o.frames, o.removed);
  looked.frames = o.frames;
  for (const t of clock.note(o.edits, o.verified)) {
    // Verified: a snapshot taken from now on shows the source's value, and lets the screen rest.
    for (const f of o.frames)
      if (editShows(t, f, o.pages) && !restingScreens.showsSnapshot(f.id)) o.snapshotAgain(f.id);
  }
  const facts = keepingCounted(factsOf(o, clock), now);
  noteUse(facts, now);
  const cands = candidates(facts);
  const plan = planResting(cands, now, restTimes(window.location.search));
  for (const id of plan.wake) restingScreens.wake(id);
  wakeToTell(cands, now, o);
  // Their pages are gone: nothing is to be applied to or measured in them until they load again. A screen the plan
  // chose but that stays live (Keep every screen live) has its page, and so is still heard.
  for (const id of restingScreens.rest(plan.rest)) o.pageLeaving(id);
}

/**
 * Puts the screens nobody is using to rest, and brings them back (resting.ts, restingScreens.ts): the board looks every
 * couple of seconds and whenever what it depends on changes, and a pointer resting on a resting screen wakes it at once.
 */
export function useResting(opts: Options): void {
  const latest = useLatest(opts);
  const looked = useRef<Looked>({ clock: new VerifiedClock(), frames: [] });

  useEffect(() => {
    const stop = screenHover.watch();
    const stopGestures = gestures.watch();
    const timer = setInterval(() => look(latest.current, looked.current), LOOK_EVERY);
    return () => {
      stop();
      stopGestures();
      clearInterval(timer);
    };
  }, [latest]);

  useEffect(() => {
    restingScreens.setOff(opts.keepLive);
  }, [opts.keepLive]);

  // What brings a screen back or keeps it live changes: don't wait for the next look.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a look reads the latest options through a ref
  useEffect(() => {
    look(latest.current, looked.current);
  }, [
    opts.selection,
    opts.edits,
    opts.sent,
    opts.working,
    opts.layered,
    opts.commentOn,
    opts.frames,
    opts.keepLive,
    opts.counting,
  ]);
}
