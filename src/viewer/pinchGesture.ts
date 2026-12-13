// Two fingers on the viewer's board: the distance between them zooms and their midpoint pans, as one gesture. Plain
// maths, kept apart from the pointer handling in useViewerPan.ts so it can be tested.

import { type View, zoomAt } from '../shell/viewport.ts';

export interface Point {
  x: number;
  y: number;
}

export type Pair = readonly [Point, Point];

const midpoint = (p: Pair): Point => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
const gap = (p: Pair): number => Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y);

/**
 * The view after two fingers moved from `from` to `to` (positions in the viewport's own px): zoomed by how much their
 * gap changed, about where their midpoint was, then carried along as the midpoint moved. Fingers that start on the
 * same spot give no zoom to work from, so only the pan applies.
 */
export function pinchView(v: View, from: Pair, to: Pair): View {
  const before = gap(from);
  const m0 = midpoint(from);
  const m1 = midpoint(to);
  const scaled = before > 0 ? zoomAt(v, m0.x, m0.y, v.z * (gap(to) / before)) : v;
  return { ...scaled, x: scaled.x + (m1.x - m0.x), y: scaled.y + (m1.y - m0.y) };
}

/** The first two of the touches held down, in the order they came, or nothing while there are fewer than two. */
export function firstTwo(touches: ReadonlyMap<number, Point>): Pair | undefined {
  const [a, b] = [...touches.values()];
  return a && b ? [a, b] : undefined;
}

/** Two points in the page's px as the viewport's own, whose top left is `origin` (nothing, if it isn't there). */
export function pairInViewport(pair: Pair, origin: { left: number; top: number } | undefined): Pair {
  const at = (p: Point) => ({ x: p.x - (origin?.left ?? 0), y: p.y - (origin?.top ?? 0) });
  return [at(pair[0]), at(pair[1])];
}
