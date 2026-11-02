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

/**
 * The side a line let go at `p` attaches to: the nearest, or none in the middle
 * of the thing, which leaves it to whichever side faces the other end.
 */
export function sideAt(s: Shape, p: Point): Side | undefined {
  const c = centerOf(s);
  const local = rotate(p, c, -s.angle);
  if (Math.abs(local.x - c.x) < s.width / 4 && Math.abs(local.y - c.y) < s.height / 4) return undefined;
  return nearestSide(s, p);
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

/** An arrowhead's three corners, its tip at `tip`, pointing away from `tail`. */
export function arrowHead(tip: Point, tail: Point, size: number): string {
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
  const corner = (turn: number) => `${tip.x - size * Math.cos(angle + turn)},${tip.y - size * Math.sin(angle + turn)}`;
  return `${tip.x},${tip.y} ${corner(0.45)} ${corner(-0.45)}`;
}

const OUT: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** How far a line runs straight out of a side before it may turn. */
const STUB = 24;
const CORNER = 12;

const isAcross = (d: Point) => d.x !== 0;
const flip = (p: Point): Point => ({ x: p.y, y: p.x });

/** Which way a free end points: across the way the other end leaves, so the line makes one bend. */
function freeDirection(from: Point, to: Point, other?: Side): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const across = other ? !isAcross(OUT[other]) : Math.abs(dx) >= Math.abs(dy);
  if (across ? dx !== 0 : dy === 0) return { x: Math.sign(dx) || 1, y: 0 };
  return { x: 0, y: Math.sign(dy) || 1 };
}

/** The corners between two points, each heading out along its own direction. */
function corners(p: Point, dp: Point, q: Point, dq: Point): Point[] {
  if (!isAcross(dp) && !isAcross(dq)) return corners(flip(p), flip(dp), flip(q), flip(dq)).map(flip);
  if (isAcross(dp) && isAcross(dq)) {
    if (dp.x === dq.x) {
      const x = dp.x > 0 ? Math.max(p.x, q.x) : Math.min(p.x, q.x);
      return [
        { x, y: p.y },
        { x, y: q.y },
      ];
    }
    // Facing each other: turn halfway across. Facing away: run between them instead.
    if ((q.x - p.x) * dp.x >= 0) {
      const x = (p.x + q.x) / 2;
      return [
        { x, y: p.y },
        { x, y: q.y },
      ];
    }
    const y = (p.y + q.y) / 2;
    return [
      { x: p.x, y },
      { x: q.x, y },
    ];
  }
  // One each way: a single corner, if neither end has to double back to reach it.
  const corner = isAcross(dp) ? { x: q.x, y: p.y } : { x: p.x, y: q.y };
  const onward = (corner.x - p.x) * dp.x + (corner.y - p.y) * dp.y >= 0;
  const arrives = (corner.x - q.x) * dq.x + (corner.y - q.y) * dq.y >= 0;
  return onward && arrives ? [corner] : [isAcross(dp) ? { x: p.x, y: q.y } : { x: q.x, y: p.y }];
}

/** Drop repeated points and points in the middle of a straight run. */
function straighten(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.01) continue;
    const before = out[out.length - 2];
    if (before && last) {
      const cross = (last.x - before.x) * (p.y - last.y) - (last.y - before.y) * (p.x - last.x);
      if (Math.abs(cross) < 0.01) out.pop();
    }
    out.push(p);
  }
  return out;
}

/** The path a line takes: straight out of each side, bending at right angles between them. */
export function connectorRoute({ a, b, fromSide, toSide }: LineEnds): Point[] {
  const da = fromSide ? OUT[fromSide] : freeDirection(a, b, toSide);
  const db = toSide ? OUT[toSide] : freeDirection(b, a, fromSide);
  const p = fromSide ? { x: a.x + da.x * STUB, y: a.y + da.y * STUB } : a;
  const q = toSide ? { x: b.x + db.x * STUB, y: b.y + db.y * STUB } : b;
  const route = straighten([a, p, ...corners(p, da, q, db), q, b]);
  // A line just started has no length yet, but still has two ends to draw.
  return route.length > 1 ? route : [a, b];
}

/** An SVG path along the points, its corners rounded. */
export function roundedPath(points: Point[], radius = CORNER): string {
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [prev, at, next] = [points[i - 1], points[i], points[i + 1]];
    const toPrev = Math.hypot(prev.x - at.x, prev.y - at.y);
    const toNext = Math.hypot(next.x - at.x, next.y - at.y);
    const r = Math.min(radius, toPrev / 2, toNext / 2);
    const inX = at.x + ((prev.x - at.x) / toPrev) * r;
    const inY = at.y + ((prev.y - at.y) / toPrev) * r;
    const outX = at.x + ((next.x - at.x) / toNext) * r;
    const outY = at.y + ((next.y - at.y) / toNext) * r;
    d += ` L${inX} ${inY} Q${at.x} ${at.y} ${outX} ${outY}`;
  }
  const end = points[points.length - 1];
  return `${d} L${end.x} ${end.y}`;
}

/** Halfway along the path, where a label goes. */
export function middleOf(points: Point[]): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let left = lengths.reduce((sum, l) => sum + l, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i];
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * t,
        y: points[i].y + (points[i + 1].y - points[i].y) * t,
      };
    }
    left -= lengths[i];
  }
  return points[0];
}

/** The notes and lines as Claude reads them, with screens by the names people copy. A note hidden from AI stays out, with its lines. */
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
  const hidden = new Set(board.notes.filter((n) => n.hiddenFromAI).map((n) => n.id));
  const touchesHidden = (e: ConnectorEnd) => isAttached(e) && hidden.has(e.item);
  return {
    notes: board.notes
      .filter((n) => !n.hiddenFromAI)
      .map((n) => {
        const c = centerOf({ x: n.x, y: n.y, ...NOTE_SIZE, angle: 0 });
        const under = board.frames.find((f) => {
          const size = sizeOf(f, {});
          return c.x >= f.x && c.x <= f.x + size.width && c.y >= f.y && c.y <= f.y + size.height;
        });
        const over = under && screen(under.id);
        return { id: n.id, text: markedText(n.runs), ...(over && { over }) };
      }),
    lines: board.connectors
      .filter((c) => !touchesHidden(c.from) && !touchesHidden(c.to))
      .map((c) => ({
        id: c.id,
        from: end(c.from),
        to: end(c.to),
        arrow: c.arrow,
        ...(c.label && { label: c.label }),
      })),
  };
}
