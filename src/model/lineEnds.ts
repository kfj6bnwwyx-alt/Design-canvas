// Lines' ends that sit on an element in a screen's page. The screen's inspector follows each one's box with the
// comment pins (`track-pins`), and the line is drawn to the box while it's in view.

import type { ElementRef } from '../shared/elementRef.ts';
import { samePage } from '../shared/paths.ts';
import type { PinRect, PinRef } from '../shared/protocol.ts';
import { type AttachedEnd, type Board, type Connector, type FrameModel, sizeOf } from './board.ts';
import { isAttached } from './connectors.ts';
import type { Shape } from './shapes.ts';
import type { Size } from './viewport.ts';

/** Per screen, per pin or line end: where its element is, or null when that screen can't find it. */
export type PinRects = Record<string, Record<string, PinRect | null>>;

export const END_NAMES = ['from', 'to'] as const;
/** Which end of a line. */
export type EndName = (typeof END_NAMES)[number];

/** The boxes of a line's ends that are on an element in view, in world px. */
export type EndBoxes = Partial<Record<EndName, Shape>>;

/** What an end's element is followed as: no thread's id, which has no colon. */
export const endKey = (line: string, which: EndName) => `${line}:${which}`;

/** An end on an element, when it is one. */
export function elementEnd(
  c: Pick<Connector, 'from' | 'to'>,
  which: EndName,
): (AttachedEnd & { element: ElementRef }) | null {
  const end = c[which];
  return isAttached(end) && end.element ? { ...end, element: end.element } : null;
}

/** The ends a screen's inspector should follow: those on an element of the page it shows. */
export function endRefsFor(connectors: Connector[], frame: FrameModel): PinRef[] {
  return connectors.flatMap((c) =>
    END_NAMES.flatMap((which) => {
      const end = elementEnd(c, which);
      if (!end || end.item !== frame.id || !samePage(end.element.page, frame.path)) return [];
      const { selector, text, html } = end.element;
      return [{ id: endKey(c.id, which), selector, text, html }];
    }),
  );
}

type Box = Size & { x: number; y: number };

/** The part of a box that's in its screen, or nothing when none of it is: a line ends on what can be seen. */
export function shownPart(box: Box, size: Size): Box | null {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const width = Math.min(size.width, box.x + box.width) - x;
  const height = Math.min(size.height, box.y + box.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** A box in a screen's page as an outline on the board. */
export const boxOn = (frame: FrameModel, box: Box): Shape => ({
  x: frame.x + box.x,
  y: frame.y + box.y,
  width: box.width,
  height: box.height,
  angle: 0,
});

/** Where one end's element is on the board, or nothing when its screen doesn't show it. */
function endBox(
  board: Board,
  c: Connector,
  which: EndName,
  sizes: Record<string, Size>,
  rects: PinRects,
): Shape | null {
  const end = elementEnd(c, which);
  const frame = end && board.frames.find((f) => f.id === end.item);
  if (!end || !frame || !samePage(end.element.page, frame.path)) return null;
  const rect = rects[frame.id]?.[endKey(c.id, which)]?.rect;
  const shown = rect && shownPart(rect, sizeOf(frame, sizes));
  return shown ? boxOn(frame, shown) : null;
}

/** The boxes of a line's ends that are on an element in view. */
export function endBoxes(board: Board, c: Connector, sizes: Record<string, Size>, rects: PinRects): EndBoxes {
  const boxes: EndBoxes = {};
  for (const which of END_NAMES) {
    const box = endBox(board, c, which, sizes, rects);
    if (box) boxes[which] = box;
  }
  return boxes;
}
