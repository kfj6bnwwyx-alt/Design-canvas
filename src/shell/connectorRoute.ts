// How a connector line is drawn between its two ends: the path it takes, and the marks on it.
import type { Side } from '../model/board.ts';
import type { LineEnds } from '../model/connectors.ts';
import type { Point } from '../model/shapes.ts';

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

const twoCorners = (a: Point, b: Point): Point[] => [a, b];

/** Both ends leaving sideways. */
function sidewaysCorners(p: Point, dp: Point, q: Point, dq: Point): Point[] {
  if (dp.x === dq.x) {
    const x = dp.x > 0 ? Math.max(p.x, q.x) : Math.min(p.x, q.x);
    return twoCorners({ x, y: p.y }, { x, y: q.y });
  }
  // Facing each other: turn halfway across. Facing away: run between them instead.
  if ((q.x - p.x) * dp.x >= 0) {
    const x = (p.x + q.x) / 2;
    return twoCorners({ x, y: p.y }, { x, y: q.y });
  }
  const y = (p.y + q.y) / 2;
  return twoCorners({ x: p.x, y }, { x: q.x, y });
}

/** One end each way: a single corner, if neither end has to double back to reach it. */
function mixedCorner(p: Point, dp: Point, q: Point, dq: Point): Point[] {
  const corner = isAcross(dp) ? { x: q.x, y: p.y } : { x: p.x, y: q.y };
  const onward = (corner.x - p.x) * dp.x + (corner.y - p.y) * dp.y >= 0;
  const arrives = (corner.x - q.x) * dq.x + (corner.y - q.y) * dq.y >= 0;
  return onward && arrives ? [corner] : [isAcross(dp) ? { x: p.x, y: q.y } : { x: q.x, y: p.y }];
}

/** The corners between two points, each heading out along its own direction. */
function corners(p: Point, dp: Point, q: Point, dq: Point): Point[] {
  if (!isAcross(dp) && !isAcross(dq)) return sidewaysCorners(flip(p), flip(dp), flip(q), flip(dq)).map(flip);
  return isAcross(dp) && isAcross(dq) ? sidewaysCorners(p, dp, q, dq) : mixedCorner(p, dp, q, dq);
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
