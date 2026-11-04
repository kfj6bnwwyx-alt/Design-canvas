import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { Thread } from '../shared/comment.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { PinRectStore, pinRefsFor, statusOf } from './pins.ts';

interface Options {
  frames: FrameModel[];
  connected: Record<string, boolean>;
  threads: Thread[];
  /** The thread open just now: followed even when resolved. */
  openId: string | null;
  inspectors: Inspectors;
}

/** Where pinned elements are: each screen's inspector follows those on its page and reports their boxes. */
export function usePinTracking({ frames, connected, threads, openId, inspectors }: Options) {
  const pinRects = useMemo(() => new PinRectStore(), []);
  // Re-renders only when a pin is found, moved or lost: not as pages scroll.
  useSyncExternalStore(pinRects.subscribe, () => statusOf(pinRects.get()));
  const tracked = useRef<Record<string, string>>({});

  // Sent only when a screen's list changes.
  useEffect(() => {
    for (const f of frames) {
      if (!connected[f.id]) continue;
      const pins = pinRefsFor(threads, f, openId);
      const key = JSON.stringify(pins);
      if (tracked.current[f.id] === key) continue;
      tracked.current[f.id] = key;
      inspectors.send(f.id, { type: 'track-pins', pins });
    }
  }, [frames, connected, threads, openId, inspectors]);

  return {
    pinRects,
    /** A new page load follows its pins afresh. */
    pageLoaded: (frameId: string) => {
      delete tracked.current[frameId];
      pinRects.set(frameId, null);
    },
  };
}
