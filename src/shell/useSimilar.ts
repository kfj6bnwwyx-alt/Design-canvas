import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import type { NamedThing } from '../shared/names.ts';
import type { TakenOut } from '../shared/similar.ts';
import type { Inspectors } from './bridge.ts';
import { restingScreens } from './restingScreens.ts';
import type { ElementSelection } from './selection.ts';
import { reachOf, type ScreenCount, similarCounts, type Tally, tally } from './similarCounts.ts';
import { similarReaches } from './similarReaches.ts';
import { snapshotStore } from './snapshotStore.ts';

/** How long a new page is given to have the element again (`findLater` gives up after 3 s), in ms. */
const FOUND_WITHIN = 5000;

/** How often a count still coming in is looked at again: a screen that never answers is given up on. */
const LOOK_AGAIN = 1000;

export interface SimilarScreen extends ScreenCount {
  /** The screen's name, as everywhere else. */
  name: string;
}

export interface SimilarApi extends Tally {
  on: boolean;
  /** Whether what's selected can be looked for. */
  available: boolean;
  toggle: () => void;
  /** Each screen's count, in the board's order; none while it's off. */
  list: SimilarScreen[];
  /** A screen's page, or its snapshot, has loaded: ask it too. */
  tell: (frameId: string) => void;
  /** How many matches the person has taken out (the × on their outlines). */
  takenOut: number;
  /** Which. */
  out: readonly TakenOut[];
  /** Leave one out, as its × does. */
  takeOut: (one: TakenOut) => void;
  /** Count them again, or only this one. */
  putBack: (one?: TakenOut) => void;
  /** How many on the board once every screen has said, each page once and the element itself included; else null. */
  reach: number | null;
  /** Changes with every answer, for what looks at the screens when it does (useResting.ts). */
  version: number;
}

const NONE: ScreenCount[] = [];

/** Each screen's count as it stands, looked at again now and then while any is still to come. */
function useCounts(frames: readonly FrameModel[], on: boolean, version: number): ScreenCount[] {
  const [tick, setTick] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` and `tick` say when to look again
  const counts = useMemo(() => {
    if (!on) return NONE;
    const standing = {
      now: Date.now(),
      appUp: snapshotStore.isAppUp(),
      isResting: (id: string) => restingScreens.isResting(id),
    };
    return frames.map((f) => similarCounts.count(f.id, standing));
  }, [frames, on, version, tick]);
  const waiting = counts.some((c) => c.state === 'counting');
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setTick((n) => n + 1), LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [waiting]);
  return counts;
}

/**
 * Show similar: every screen outlines and counts what is like the selected element, until it's turned off or something
 * else is selected. Not kept for the next selection, since each count can wake every screen at rest.
 */
export function useSimilar(
  inspectors: Pick<Inspectors, 'send'>,
  frames: readonly FrameModel[],
  selected: ElementSelection | null,
  names: readonly NamedThing[],
  /** Let go of the selection in a screen whose new page no longer has the element. */
  elementGone: (frameId: string) => void,
  /** Which addresses are one page for edits: an edit's reach counts each once. */
  pages: EditPages,
): SimilarApi {
  const version = useSyncExternalStore(similarCounts.subscribe, similarCounts.version);
  const elementId = selected?.el.id ?? null;
  const subject = similarCounts.subject();
  const on = subject !== null && subject.elementId === elementId;
  const counts = useCounts(frames, on, version);

  const askAll = () => {
    for (const f of frames) inspectors.send(f.id, { type: 'show-similar', ask: similarCounts.ask() });
  };
  const toggle = () => {
    if (on || !selected) similarCounts.stop();
    else similarCounts.start(selected);
    askAll();
  };
  const tell = useCallback(
    (frameId: string) => {
      const ask = similarCounts.ask(frameId);
      if (ask) inspectors.send(frameId, { type: 'show-similar', ask });
    },
    [inspectors],
  );

  // An element not found again is gone: the selection goes, and Show similar with it (below).
  const following = similarCounts.following();
  const gone = useRef(elementGone);
  gone.current = elementGone;
  useEffect(() => {
    if (!following) return;
    const timer = setTimeout(() => gone.current(following), FOUND_WITHIN);
    return () => clearTimeout(timer);
  }, [following]);

  // Something else is selected, or nothing: the outlines go with what they were of.
  const left = subject !== null && !on;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once for each selection let go
  useEffect(() => {
    if (!left) return;
    similarCounts.stop();
    askAll();
  }, [left]);

  // One taken out or put back: the screens are asked again, with what's left out now.
  const out = similarCounts.out();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when what is taken out changes
  useEffect(() => {
    if (on) askAll();
  }, [out]);

  const sums = tally(counts);
  // Kept as each screen answers, so an edit sent while some are still to come says what is known.
  const answered = counts.some((c) => c.frameId === subject?.frameId && c.count !== null);
  useEffect(() => {
    if (on && subject && answered) similarReaches.note(subject, reachOf(subject, counts, frames, pages));
  }, [on, subject, counts, frames, answered, pages]);

  const done = on && subject && answered && sums.waiting === 0;
  const reach = done ? reachOf(subject, counts, frames, pages).count : null;
  const nameOf = (id: string) => names.find((n) => n.kind === 'screen' && n.frameId === id)?.name ?? 'Screen';
  return {
    ...sums,
    reach,
    on,
    available: !!selected?.el.likeness,
    toggle,
    list: counts.map((c) => ({ ...c, name: nameOf(c.frameId) })),
    tell,
    version,
    takenOut: on ? out.length : 0,
    out,
    takeOut: (one) => similarCounts.takeOut(one, frames),
    putBack: (one) => similarCounts.putBack(frames, one),
  };
}
