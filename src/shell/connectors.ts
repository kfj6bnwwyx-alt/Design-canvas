// Where connector lines end: at the middle of a side of one thing on the board,
// or at a free point. Ends attached to a thing follow it.
import type { Board, Connector, ConnectorEnd, Side } from './board.ts';
import type { Size } from './camera.ts';
import { centerOf, facingSide, type Heights, type Point, type Shape, shapeOf, sidePoint } from './shapes.ts';

export const isAttached = (end: ConnectorEnd): end is { item: string; side?: Side } => 'item' in end;

/** Where a line's ends are drawn, and the sides they leave by (none for a free end). */
export interface LineEnds {
  a: Point;
  b: Point;
  fromSide?: Side;
  toSide?: Side;
}

/** A connector's two drawn ends, or null when an end's thing is gone. */
export function connectorLine(
  board: Board,
  c: Pick<Connector, 'from' | 'to'>,
  sizes: Record<string, Size>,
  heights: Heights,
): LineEnds | null {
  const shape = (end: ConnectorEnd) => (isAttached(end) ? shapeOf(board, end.item, sizes, heights) : null);
  const from = shape(c.from);
  const to = shape(c.to);
  if ((isAttached(c.from) && !from) || (isAttached(c.to) && !to)) return null;
  // Where each end points from, before a side facing the other end can be picked.
  const aim = (end: ConnectorEnd, s: Shape | null): Point => {
    if (!s) return end as Point;
    return isAttached(end) && end.side ? sidePoint(s, end.side) : centerOf(s);
  };
  const sideOf = (end: ConnectorEnd, s: Shape | null, other: Point): Side | undefined => {
    if (!s || !isAttached(end)) return undefined;
    return end.side ?? facingSide(s, other);
  };
  const fromSide = sideOf(c.from, from, aim(c.to, to));
  const toSide = sideOf(c.to, to, aim(c.from, from));
  return {
    a: from && fromSide ? sidePoint(from, fromSide) : (c.from as Point),
    b: to && toSide ? sidePoint(to, toSide) : (c.to as Point),
    ...(fromSide && { fromSide }),
    ...(toSide && { toSide }),
  };
}

const MIN_LENGTH = 8;

/** Whether two ends make a line worth keeping: not one thing to itself, nor a stray click. */
export function canConnect(from: ConnectorEnd, to: ConnectorEnd): boolean {
  if (isAttached(from) && isAttached(to)) return from.item !== to.item;
  if (isAttached(from) || isAttached(to)) return true;
  return Math.hypot(from.x - to.x, from.y - to.y) >= MIN_LENGTH;
}
