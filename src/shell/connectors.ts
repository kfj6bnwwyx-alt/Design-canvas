// Where connector lines run: from the middle of a side of one thing on the
// board to a side of another, or to a free point. Ends attached to a thing follow it.
import type { BoardEnd, BoardNotes } from '../shared/boardNotes.ts';
import type { NamedThing } from '../shared/names.ts';
import { type Board, type Connector, type ConnectorEnd, NOTE_ANGLE, NOTE_SIZE, type Side, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { markedText } from './notes.ts';

export interface Point {
  x: number;
  y: number;
}

/** A thing's outline: `angle` (degrees) turns it about its centre. */
export interface Shape extends Point, Size {
  angle: number;
}

/** Measured heights of notes, which grow with their text. */
export type Heights = Record<string, number>;

export const isAttached = (end: ConnectorEnd): end is { item: string; side?: Side } => 'item' in end;

function rotate(p: Point, about: Point, degrees: number): Point {
  const r = (degrees * Math.PI) / 180;
  const dx = p.x - about.x;
  const dy = p.y - about.y;
  return {
    x: about.x + dx * Math.cos(r) - dy * Math.sin(r),
    y: about.y + dx * Math.sin(r) + dy * Math.cos(r),
  };
}

const centerOf = (s: Shape): Point => ({ x: s.x + s.width / 2, y: s.y + s.height / 2 });

export function shapeOf(board: Board, id: string, sizes: Record<string, Size>, heights: Heights): Shape | null {
  const note = board.notes.find((n) => n.id === id);
  if (note) {
    const height = heights[id] ?? NOTE_SIZE.height;
    return { x: note.x, y: note.y, width: NOTE_SIZE.width, height, angle: NOTE_ANGLE };
  }
  const frame = board.frames.find((f) => f.id === id);
  return frame ? { x: frame.x, y: frame.y, ...sizeOf(frame, sizes), angle: 0 } : null;
}

function contains(s: Shape, p: Point): boolean {
  const c = centerOf(s);
  const local = rotate(p, c, -s.angle);
  return Math.abs(local.x - c.x) <= s.width / 2 && Math.abs(local.y - c.y) <= s.height / 2;
}

/** The topmost thing at a world point, in drawing order: notes, then screens. */
export function itemAt(board: Board, p: Point, sizes: Record<string, Size>, heights: Heights): string | null {
  const ids = [...board.notes, ...board.frames].map((i) => i.id);
  return (
    ids.find((id) => {
      const s = shapeOf(board, id, sizes, heights);
      return s && contains(s, p);
    }) ?? null
  );
}

/** The middle of one of the shape's sides. */
export function sidePoint(s: Shape, side: Side): Point {
  const c = centerOf(s);
  const local = {
    top: { x: c.x, y: s.y },
    right: { x: s.x + s.width, y: c.y },
    bottom: { x: c.x, y: s.y + s.height },
    left: { x: s.x, y: c.y },
  }[side];
  return rotate(local, c, s.angle);
}

/** The side a point is closest to: where a line let go on a thing attaches. */
export function nearestSide(s: Shape, p: Point): Side {
  const c = centerOf(s);
  const local = rotate(p, c, -s.angle);
  const across = s.width / 2 - Math.abs(local.x - c.x);
  const along = s.height / 2 - Math.abs(local.y - c.y);
  if (across < along) return local.x < c.x ? 'left' : 'right';
  return local.y < c.y ? 'top' : 'bottom';
}

/** The side that faces a point. */
export function facingSide(s: Shape, toward: Point): Side {
  const c = centerOf(s);
  const local = rotate(toward, c, -s.angle);
  const dx = (local.x - c.x) / s.width;
  const dy = (local.y - c.y) / s.height;
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'top' : 'bottom';
}

/** A connector's two drawn ends, or null when an end's thing is gone. */
export function connectorLine(
  board: Board,
  c: Pick<Connector, 'from' | 'to'>,
  sizes: Record<string, Size>,
  heights: Heights,
): { a: Point; b: Point } | null {
  const shape = (end: ConnectorEnd) => (isAttached(end) ? shapeOf(board, end.item, sizes, heights) : null);
  const from = shape(c.from);
  const to = shape(c.to);
  if ((isAttached(c.from) && !from) || (isAttached(c.to) && !to)) return null;
  // Where each end points from, before a side facing the other end can be picked.
  const aim = (end: ConnectorEnd, s: Shape | null): Point => {
    if (!s) return end as Point;
    return isAttached(end) && end.side ? sidePoint(s, end.side) : centerOf(s);
  };
  const place = (end: ConnectorEnd, s: Shape | null, other: Point): Point => {
    if (!s || !isAttached(end)) return end as Point;
    return sidePoint(s, end.side ?? facingSide(s, other));
  };
  return { a: place(c.from, from, aim(c.to, to)), b: place(c.to, to, aim(c.from, from)) };
}

const MIN_LENGTH = 8;

/** Whether two ends make a line worth keeping: not one thing to itself, nor a stray click. */
export function canConnect(from: ConnectorEnd, to: ConnectorEnd): boolean {
  if (isAttached(from) && isAttached(to)) return from.item !== to.item;
  if (isAttached(from) || isAttached(to)) return true;
  return Math.hypot(from.x - to.x, from.y - to.y) >= MIN_LENGTH;
}

/** An arrowhead's three corners, its tip at `tip`, pointing away from `tail`. */
export function arrowHead(tip: Point, tail: Point, size: number): string {
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
  const corner = (turn: number) => `${tip.x - size * Math.cos(angle + turn)},${tip.y - size * Math.sin(angle + turn)}`;
  return `${tip.x},${tip.y} ${corner(0.45)} ${corner(-0.45)}`;
}

/** The middle of a line, where its label goes. */
export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** The notes and lines as Claude reads them, with screens by the names people copy. */
export function boardNotes(board: Board, names: NamedThing[]): BoardNotes {
  const screen = (id: string) => {
    const frame = board.frames.find((f) => f.id === id);
    if (!frame) return null;
    return { screen: names.find((n) => n.kind === 'screen' && n.frameId === id)?.name ?? frame.path, page: frame.path };
  };
  const end = (e: ConnectorEnd): BoardEnd => {
    if (!isAttached(e)) return { point: { x: e.x, y: e.y } };
    const side = e.side ? { side: e.side } : {};
    return { ...(screen(e.item) ?? { note: e.item }), ...side };
  };
  return {
    notes: board.notes.map((n) => {
      const c = centerOf({ x: n.x, y: n.y, ...NOTE_SIZE, angle: 0 });
      const under = board.frames.find((f) => {
        const size = sizeOf(f, {});
        return c.x >= f.x && c.x <= f.x + size.width && c.y >= f.y && c.y <= f.y + size.height;
      });
      const over = under && screen(under.id);
      return { id: n.id, text: markedText(n.runs), ...(over && { over }) };
    }),
    lines: board.connectors.map((c) => ({
      id: c.id,
      from: end(c.from),
      to: end(c.to),
      arrow: c.arrow,
      ...(c.label && { label: c.label }),
    })),
  };
}
