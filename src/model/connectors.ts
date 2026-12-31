// Where connector lines end: at the middle of a side of one thing on the board,
// or at a free point. Ends attached to a thing follow it.
import type { AttachedEnd, Board, Connector, ConnectorEnd, Side } from './board.ts';
import type { EndBoxes } from './lineEnds.ts';
import { centerOf, facingSide, type Heights, type Point, type Shape, shapeOf, sidePoint } from './shapes.ts';
import type { Size } from './viewport.ts';

export const isAttached = (end: ConnectorEnd): end is AttachedEnd => 'item' in end;

/** Where a line's ends are drawn, and the sides they leave by (none for a free end). */
export interface LineEnds {
  a: Point;
  b: Point;
  fromSide?: Side;
  toSide?: Side;
}

/** One end as it's drawn: its outline (none for a free point) and the side it was fixed to, if any. */
interface DrawnEnd {
  end: ConnectorEnd;
  shape: Shape | null;
  side?: Side;
}

/** Where an end points from, before a side facing the other end can be picked. */
function aim({ end, shape, side }: DrawnEnd): Point {
  if (!shape) return end as Point;
  return side ? sidePoint(shape, side) : centerOf(shape);
}

/** The side an end leaves by: the one it was fixed to, or the one facing the other end. */
const sideOf = (d: DrawnEnd, other: Point): Side | undefined =>
  d.shape ? (d.side ?? facingSide(d.shape, other)) : undefined;

/**
 * A connector's two drawn ends, or null when an end's thing is gone. An end with a box in `boxes` is on an element in
 * view: it's drawn to that box, by the side facing the other end, and not to its screen.
 */
export function connectorLine(
  board: Board,
  c: Pick<Connector, 'from' | 'to'>,
  sizes: Record<string, Size>,
  heights: Heights,
  boxes: EndBoxes = {},
): LineEnds | null {
  const drawn = (end: ConnectorEnd, box: Shape | undefined): DrawnEnd | null => {
    if (!isAttached(end)) return { end, shape: null };
    if (box) return { end, shape: box };
    const shape = shapeOf(board, end.item, sizes, heights);
    return shape && { end, shape, side: end.side };
  };
  const from = drawn(c.from, boxes.from);
  const to = drawn(c.to, boxes.to);
  if (!from || !to) return null;
  const fromSide = sideOf(from, aim(to));
  const toSide = sideOf(to, aim(from));
  return {
    a: from.shape && fromSide ? sidePoint(from.shape, fromSide) : (c.from as Point),
    b: to.shape && toSide ? sidePoint(to.shape, toSide) : (c.to as Point),
    ...(fromSide && { fromSide }),
    ...(toSide && { toSide }),
  };
}

const differentElements = (a: AttachedEnd, b: AttachedEnd) =>
  !!a.element && !!b.element && a.element.selector !== b.element.selector;

const MIN_LENGTH = 8;

/** Whether two ends make a line worth keeping: not one thing to itself, nor a stray click. */
export function canConnect(from: ConnectorEnd, to: ConnectorEnd): boolean {
  // Two elements of one screen can be joined; a thing to itself can't.
  if (isAttached(from) && isAttached(to)) return from.item !== to.item || differentElements(from, to);
  if (isAttached(from) || isAttached(to)) return true;
  return Math.hypot(from.x - to.x, from.y - to.y) >= MIN_LENGTH;
}
