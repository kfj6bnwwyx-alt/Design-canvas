// Where a published board's lines end on elements: in a picture, where publishing found the element; in a page the
// board frames, where that page's inspector says it is now.

import type { PinRef } from '../shared/protocol.ts';
import type { PublishedEnd } from '../shared/published.ts';
import type { Board, Connector } from '../shell/board.ts';
import type { Size } from '../shell/camera.ts';
import { boxOn, type EndBoxes, endBoxes, endRefsFor } from '../shell/lineEnds.ts';
import type { PinRects } from '../shell/pins.ts';

const NO_SIZES: Record<string, Size> = {};

/** The boxes one line is drawn to. A picture's are as published; a framed page's follow the page. */
export function lineBoxes(board: Board, line: Connector, ends: PublishedEnd[], rects: PinRects): EndBoxes {
  const boxes = endBoxes(board, line, NO_SIZES, rects);
  for (const end of ends) {
    const frame = end.line === line.id && board.frames.find((f) => f.id === end.screen);
    if (frame) boxes[end.which] = boxOn(frame, end);
  }
  return boxes;
}

/** The elements lines end on in a framed screen, for its inspector to follow with the pins: on the page it shows now. */
export function endsToFollow(board: Board, screen: string, page: string): PinRef[] {
  const frame = board.frames.find((f) => f.id === screen);
  return frame ? endRefsFor(board.connectors, { ...frame, path: page }) : [];
}
