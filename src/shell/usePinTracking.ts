import { useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from 'react';
import type { Connector, FrameModel } from '../model/board.ts';
import { endRefsFor } from '../model/lineEnds.ts';
import type { Thread } from '../shared/comment.ts';
import { agentRefsFor } from './agentPin.ts';
import type { Inspectors } from './bridge.ts';
import { followedScreens, screensFollowed } from './followedScreens.ts';
import { PinRectStore, pinRefsFor, statusOf } from './pins.ts';

interface Options {
  frames: FrameModel[];
  connected: Record<string, boolean>;
  /** Screens whose pins are followed in their last-seen snapshot, not their live page. */
  reading?: Record<string, boolean>;
  threads: Thread[];
  /** The board's lines: an end on an element is followed with the pins. */
  connectors: Connector[];
  /** The thread open just now: followed even when resolved. */
  openId: string | null;
  inspectors: Inspectors;
  /** The element Claude is working on in each screen: followed too, for its marker. */
  agentMarks?: Record<string, string | null>;
}

const NO_MARKS: Record<string, string | null> = {};

/** Where pinned elements are, and those lines end on: each screen's inspector follows those on its page and reports their boxes. */
export function usePinTracking({
  frames,
  connected,
  reading,
  threads,
  connectors,
  openId,
  inspectors,
  agentMarks = NO_MARKS,
}: Options) {
  const pinRects = useMemo(() => new PinRectStore(), []);
  // Re-renders only when a pin is found, moved or lost: not as pages scroll.
  useSyncExternalStore(pinRects.subscribe, () => statusOf(pinRects.get()));
  const tracked = useRef<Record<string, string>>({});
  // A snapshot's load can change nothing else here (a newer one taking the place of the one shown), so it's counted.
  const [loads, loaded] = useReducer((n: number) => n + 1, 0);

  // A resting screen out of view keeps its snapshot's frame while something is followed in it.
  useEffect(
    () => followedScreens.set(screensFollowed(frames, threads, connectors, openId)),
    [frames, threads, connectors, openId],
  );

  // Sent only when a screen's list changes, or its page or snapshot is a new one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `loads` is why it runs again after a snapshot's load
  useEffect(() => {
    for (const f of frames) {
      if (!connected[f.id]) continue;
      const pins = [...pinRefsFor(threads, f, openId), ...endRefsFor(connectors, f), ...agentRefsFor(agentMarks, f)];
      // The same pins are sent again to a snapshot that took over from the page, and to the page that took over from it.
      const key = JSON.stringify([pins, !!reading?.[f.id]]);
      if (tracked.current[f.id] === key) continue;
      tracked.current[f.id] = key;
      inspectors.send(f.id, { type: 'track-pins', pins });
    }
  }, [frames, connected, reading, threads, connectors, openId, inspectors, agentMarks, loads]);

  return {
    pinRects,
    /** A new page load follows its pins afresh. */
    pageLoaded: (frameId: string) => {
      delete tracked.current[frameId];
      pinRects.set(frameId, null);
    },
    /**
     * A new load of a screen's snapshot: told its pins again. The boxes there are stand until it reports, being those
     * of the same page, so no pin blinks off meanwhile.
     */
    followAgain: (frameId: string) => {
      delete tracked.current[frameId];
      loaded();
    },
  };
}
