// Where each comment's pin sits on the published board's screens, worked out when publishing. A spot on a screen goes
// on every screen showing its page. An element's pin needs the element found, which only a picture taken here does; a
// spot on the canvas is placed by the viewer from the thread itself.

import type { FrameModel } from '../../src/model/board.ts';
import { screenSize } from '../../src/model/publishedBoard.ts';
import { pageOf, type Thread } from '../../src/shared/comment.ts';
import { samePage } from '../../src/shared/paths.ts';
import type { PublishedPin, ScreenSource } from '../../src/shared/published.ts';
import type { FoundRect } from '../screenshot.ts';

/** Per screen, per thread: where its element was in the picture, or null when it wasn't found. */
export type FoundElements = Record<string, Record<string, FoundRect | null>>;

/** The element threads on a screen's page: what to look for when its picture is taken. */
export function elementsToFind(threads: Thread[], frame: FrameModel): { thread: string; selector: string }[] {
  return threads.flatMap((t) =>
    t.anchor.kind === 'element' && samePage(t.anchor.page, frame.path)
      ? [{ thread: t.id, selector: t.anchor.selector }]
      : [],
  );
}

type Point = { x: number; y: number };

/** A pin on the picture, if it lands on it: an element hidden or below what was taken has nowhere to show one. */
function onPicture(p: Point, size: { width: number; height: number }): Point | null {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  const inside = p.x >= 0 && p.y >= 0 && p.x <= size.width && p.y <= size.height;
  return inside ? { x: Math.round(p.x), y: Math.round(p.y) } : null;
}

function spotOn(
  thread: Thread,
  frame: FrameModel,
  source: ScreenSource | undefined,
  found: FoundElements,
): Point | null {
  const { anchor } = thread;
  const size = screenSize(frame);
  if (anchor.kind === 'screen')
    return onPicture({ x: anchor.offset.x * size.width, y: anchor.offset.y * size.height }, size);
  if (anchor.kind !== 'element' || source?.kind !== 'image') return null;
  const rect = found[frame.id]?.[thread.id];
  if (!rect || (rect.width <= 0 && rect.height <= 0)) return null;
  const { offset } = anchor;
  return onPicture({ x: rect.x + offset.x * rect.width, y: rect.y + offset.y * rect.height }, size);
}

/** Every thread's pins, on each screen showing its page where it can be placed. */
export function publishedPins(
  threads: Thread[],
  frames: FrameModel[],
  sources: Record<string, ScreenSource>,
  found: FoundElements,
): PublishedPin[] {
  return threads.flatMap((thread) => {
    const page = pageOf(thread.anchor);
    if (page === null) return [];
    return frames.flatMap((frame) => {
      if (!samePage(page, frame.path)) return [];
      const spot = spotOn(thread, frame, sources[frame.id], found);
      return spot ? [{ thread: thread.id, screen: frame.id, ...spot }] : [];
    });
  });
}
