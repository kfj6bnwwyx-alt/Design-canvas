// Where a pointer is on the board, and what a line's end would be there. The plain half of useLinkDrag.ts.

import type { Board, ConnectorEnd } from './board.ts';
import type { Size } from './camera.ts';
import { atEdge, type Spot } from './pointing.ts';
import { type Heights, itemAt, type Point, shapeOf, sideAt } from './shapes.ts';
import type { View } from './viewport.ts';

/** How near a screen's edge (screen px) an end is let go to attach to the screen by that side, not to an element. */
export const EDGE_REACH = 14;

/** A pointer position in the window as a point on the board, in world px. `origin` is the board page's top left. */
export function worldPointOf(
  at: { clientX: number; clientY: number },
  origin: { left: number; top: number } | undefined,
  view: View,
): Point {
  return {
    x: Math.round((at.clientX - (origin?.left ?? 0) - view.x) / view.z),
    y: Math.round((at.clientY - (origin?.top ?? 0) - view.y) / view.z),
  };
}

/** The end of a line at a point, as things on the board go: attached to what's there, or free. */
export function endAtPoint(board: Board, p: Point, sizes: Record<string, Size>, heights: Heights): ConnectorEnd {
  const item = itemAt(board, p, sizes, heights);
  const shape = item && shapeOf(board, item, sizes, heights);
  if (!item || !shape) return p;
  const side = sideAt(shape, p);
  return side ? { item, side } : { item };
}

/**
 * Where in a screen's page an end points, when that's worth asking about: on a screen (not a note or card over it),
 * in from its edges, and without Alt, which keeps an end on the whole screen.
 */
export function spotAtPoint(
  board: Board,
  p: Point,
  altKey: boolean,
  zoom: number,
  sizes: Record<string, Size>,
  heights: Heights,
): Spot | null {
  const item = itemAt(board, p, sizes, heights);
  const frame = board.frames.find((f) => f.id === item);
  const shape = frame && shapeOf(board, frame.id, sizes, heights);
  if (altKey || !frame || !shape || atEdge(shape, p, EDGE_REACH / zoom)) return null;
  return { frameId: frame.id, x: p.x - frame.x, y: p.y - frame.y };
}
