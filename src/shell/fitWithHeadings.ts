// Fitting the board when headings are on it. A heading's type keeps a floor on screen, so at a far zoom it is much wider
// in world px than at its own size, and a fit made to the box it has at its own size cuts it off (a right-aligned one
// grows leftward out of the window). The box depends on the zoom the fit gives, so the fit is made again at that zoom
// until it settles.

import type { Box, View } from '../model/viewport.ts';
import { MIN_ZOOM } from '../model/viewport.ts';

/** The most times the fit is made again. */
export const FIT_ROUNDS = 8;
/** Two zooms this near are one. */
const SAME = 0.002;

/**
 * The view that fits what `boundsAt` gives. It starts from today's fit (`boundsAt()`, headings at their own size, which is
 * the answer when there are none), then measures at the zoom it got and fits again, keeping the smaller zoom, at most
 * `FIT_ROUNDS` times. Where the headings alone are wider than the window the zoom stops at the floor and the view is
 * centred on `screens` (the box without them) where that is given.
 */
export function fitWithHeadings(
  boundsAt: (z?: number) => Box | null,
  fitting: (box: Box) => View | null,
  screens: Box | null = null,
): View | null {
  const first = boundsAt();
  const start = first && fitting(first);
  if (!first || !start) return null;
  let view = start;
  for (let i = 0; i < FIT_ROUNDS; i++) {
    const box = boundsAt(view.z);
    const next = box && fitting(box);
    if (!next) return view;
    const settled = Math.abs(next.z - view.z) <= view.z * SAME;
    if (next.z < view.z) view = next;
    if (settled) return view;
    if (view.z <= MIN_ZOOM) return centredOn(view, start, first, screens);
  }
  return view;
}

const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/**
 * The view at `view`'s zoom with the middle of `screens` where the middle of `first` was in `start` (which put the
 * middle of `first` at the middle of the area it fits in).
 */
function centredOn(view: View, start: View, first: Box, screens: Box | null): View {
  if (!screens) return view;
  const at = { x: middle(first).x * start.z + start.x, y: middle(first).y * start.z + start.y };
  const c = middle(screens);
  return { z: view.z, x: at.x - c.x * view.z, y: at.y - c.y * view.z };
}
