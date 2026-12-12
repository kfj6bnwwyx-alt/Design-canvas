import { type RefObject, useEffect, useRef } from 'react';
import type { FrameModel } from './board.ts';
import type { Size } from './camera.ts';
import type { TrackedEdit } from './edits.ts';
import { planResting } from './resting.ts';
import { candidates, type Facts } from './restingCandidates.ts';
import { restTimes, ScreenHover } from './restingFacts.ts';
import { screensNeedingPage } from './restingNeeds.ts';
import { restingScreens } from './restingScreens.ts';
import { screenUse } from './screenUse.ts';
import { frameOfSelection, type Selection } from './selection.ts';
import { snapshotStore } from './snapshotStore.ts';
import { useLatest } from './useLatest.ts';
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
  /** Screens Claude is working in. */
  working: Record<string, string | null>;
  layered: Record<string, boolean>;
  /** The screen a comment is being written or read on. */
  commentOn: string | null;
  /** Every screen stays live (the View menu). */
  keepLive: boolean;
  /** A screen's live page has gone: it isn't connected any more. */
  pageLeaving: (frameId: string) => void;
}

/** The screens someone is using now: selected in, the pointer resting on, clicked into or pointed at in Interact, or a comment on. */
function inUse(o: Options, hover: ScreenHover): Set<string> {
  const using = new Set<string>();
  const selected = frameOfSelection(o.selection);
  for (const f of o.frames) {
    if (f.id === selected || f.id === hover.resting() || f.id === o.commentOn || screenUse.isIn(f.id)) using.add(f.id);
  }
  return using;
}

/** What the board knows, for `candidates`. */
function factsOf(o: Options, hover: ScreenHover, lastUsed: Map<string, number>): Facts {
  const stage = o.viewport.current?.getBoundingClientRect();
  return {
    frames: o.frames,
    sizes: o.sizes,
    view: o.getView(),
    stage: { width: stage?.width ?? 0, height: stage?.height ?? 0 },
    using: inUse(o, hover),
    needsPage: screensNeedingPage({
      frames: o.frames,
      edits: o.edits,
      working: o.working,
      layered: o.layered,
      commentOn: o.commentOn,
    }),
    lastUsed,
    resting: (id) => restingScreens.showsSnapshot(id),
    touched: (id) => restingScreens.isTouched(id),
    loadedAt: (id) => restingScreens.loadedAt(id),
    wokeAt: (id) => restingScreens.wokeAt(id),
    snapshotAt: (path, width) => snapshotStore.frame(path, width).snapshot?.takenAt ?? null,
  };
}

/** Remember when each screen was last used, and that Interact was used in one (its page isn't as it loaded). */
function noteUse(facts: Facts, lastUsed: Map<string, number>, now: number): void {
  for (const f of facts.frames) {
    if (!lastUsed.has(f.id) || facts.using.has(f.id)) lastUsed.set(f.id, now);
    if (screenUse.isIn(f.id)) restingScreens.touched(f.id);
  }
}

/** One look at the board: who has been using what, then who rests and who wakes. */
function look(o: Options, hover: ScreenHover, lastUsed: Map<string, number>): void {
  const now = Date.now();
  for (const id of Object.keys(restingScreens.all())) {
    if (!o.frames.some((f) => f.id === id)) restingScreens.forget(id);
  }
  const facts = factsOf(o, hover, lastUsed);
  noteUse(facts, lastUsed, now);
  const plan = planResting(candidates(facts), now, restTimes(window.location.search));
  for (const id of plan.wake) restingScreens.wake(id);
  restingScreens.rest(plan.rest);
  // Their pages are gone: nothing is to be applied to or measured in them until they load again.
  for (const id of plan.rest) o.pageLeaving(id);
}

/**
 * Puts the screens nobody is using to rest, and brings them back (resting.ts, restingScreens.ts): the board looks every
 * couple of seconds and whenever what it depends on changes, and a pointer resting on a resting screen wakes it at once.
 */
export function useResting(opts: Options): void {
  const latest = useLatest(opts);
  const lastUsed = useRef(new Map<string, number>());
  const hover = useRef<ScreenHover | null>(null);
  if (!hover.current) hover.current = new ScreenHover(Date.now, (id) => restingScreens.wake(id));
  const mine = hover.current;

  useEffect(() => {
    const stop = mine.watch();
    const timer = setInterval(() => look(latest.current, mine, lastUsed.current), LOOK_EVERY);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [mine, latest]);

  useEffect(() => {
    restingScreens.setOff(opts.keepLive);
  }, [opts.keepLive]);

  // What brings a screen back or keeps it live changes: don't wait for the next look.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a look reads the latest options through a ref
  useEffect(() => {
    look(latest.current, mine, lastUsed.current);
  }, [opts.selection, opts.edits, opts.working, opts.layered, opts.commentOn, opts.frames, opts.keepLive]);
}
