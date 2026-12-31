import { type RefObject, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { type PinRectStore, statusOf } from '../shell/pins.ts';
import type { CameraApi } from '../shell/useCamera.ts';
import { followedPins } from './followedPins.ts';
import { spotFor } from './pinSpots.ts';
import { showPoint } from './viewTarget.ts';

interface Options {
  published: PublishedBoard;
  numbers: Map<string, number>;
  pages: Record<string, string>;
  pinRects: PinRectStore;
  thread: string | null;
  camera: Pick<CameraApi, 'getView' | 'animateTo'>;
  viewport: RefObject<HTMLElement | null>;
}

/**
 * Which threads have a pin, for the list, and bringing the picked thread's pin into view wherever it is now. Boxes move
 * every frame while a page scrolls; this only hears when an element is found or lost, so the board doesn't redraw.
 */
export function usePins({ published, numbers, pages, pinRects, thread, camera, viewport }: Options): Set<string> {
  const found = useSyncExternalStore(pinRects.subscribe, () => statusOf(pinRects.get()));
  // biome-ignore lint/correctness/useExhaustiveDependencies: the boxes are read when what's found changes, not as they move
  const placed = useMemo(
    () => followedPins(published, numbers, pages, pinRects.get()).placed,
    [published, numbers, pages, pinRects, found],
  );

  // The camera is a new object on every render, so it's read when the thread changes rather than followed: followed,
  // the pin would be pulled back into view every time the board drew, wherever the person had moved to.
  const latest = useRef({ published, numbers, pages, camera });
  latest.current = { published, numbers, pages, camera };
  useEffect(() => {
    const { published: p, numbers: n, pages: on, camera } = latest.current;
    const spot = thread ? spotFor(followedPins(p, n, on, pinRects.get()).spots, thread) : undefined;
    const area = viewport.current?.getBoundingClientRect();
    if (!spot || !area) return;
    const now = camera.getView();
    const to = showPoint(now, spot, { width: area.width, height: area.height });
    if (to !== now) camera.animateTo(to);
  }, [thread, pinRects, viewport]);

  return placed;
}
