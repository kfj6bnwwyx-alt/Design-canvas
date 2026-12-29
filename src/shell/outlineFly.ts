// Bringing an outline entry into view. The camera and the boxes are the board's own (`selectionBox`, `fitting`); this
// only keeps the item clear of what covers the board's left edge: the published viewer's outline. The canvas's own
// panels stand beside the board, so there nothing does.

import type { Board } from './board.ts';
import type { Size } from './camera.ts';
import { fitWithHeadings } from './fitWithHeadings.ts';
import { itemOf, type OutlineEntry } from './outline.ts';
import { selectionBox } from './selection.ts';
import type { Box, View } from './viewport.ts';

/** How much of the board's left the published viewer's outline covers, in px: its width and the gap on either side. */
export const OUTLINE_INSET = 276;

/**
 * The view that fits `box` in what the panel leaves. Fitting widens the box towards the left by the panel's width in
 * world px, which depends on the zoom it lands on, so it's refined a few times until the two agree.
 */
export function fitBeside(fitTo: (box: Box) => View | null, box: Box, inset: number): View | null {
  let view = fitTo(box);
  for (let i = 0; i < 4 && view; i++) {
    const room = inset / view.z;
    view = fitTo({ ...box, x: box.x - room, width: box.width + room });
  }
  return view;
}

/** How far to move what spans `from` to `to` so it lies between `low` and `high`; one too long for that starts at `low`. */
const shiftInto = (from: number, to: number, low: number, high: number): number =>
  to - from > high - low || from < low ? low - from : Math.min(0, high - to);

/**
 * The view panned as little as brings `box` in sight on the stage, at the same zoom; null when it is in sight
 * already. A box larger than the room is lined up at its top left.
 */
export function viewShowing(view: View, box: Box, stage: Size): View | null {
  const left = box.x * view.z + view.x;
  const top = box.y * view.z + view.y;
  const dx = shiftInto(left, left + box.width * view.z, 0, stage.width);
  const dy = shiftInto(top, top + box.height * view.z, 0, stage.height);
  return dx || dy ? { ...view, x: view.x + dx, y: view.y + dy } : null;
}

/** The part of the span `from` + `size` inside `low` to `high`; none of it inside is a point at the nearer end. */
function within(from: number, size: number, low: number, high: number): [number, number] {
  const start = Math.min(Math.max(from, low), high);
  return [start, Math.max(Math.min(from + size, high) - start, 0)];
}

/**
 * What a screen shows of an element's box. One scrolled out of a screen of fixed height has a box beside it on the
 * board, where there's nothing of it to see: the nearest edge of the screen stands for it.
 */
export function shownPart(box: Box, screen: Box): Box {
  const [x, width] = within(box.x, box.width, screen.x, screen.x + screen.width);
  const [y, height] = within(box.y, box.height, screen.y, screen.y + screen.height);
  return { x, y, width, height };
}

/** Where to take the camera for an entry, or null when it isn't on the board. `inset` is what covers the left edge. */
export function viewForEntry(
  entry: OutlineEntry,
  board: Board,
  sizes: Record<string, Size>,
  fitTo: (box: Box) => View | null,
  inset: number,
): View | null {
  const item = itemOf(entry);
  return fitWithHeadings(
    (z) => selectionBox(item, board, sizes, z),
    (box) => fitBeside(fitTo, box, inset),
  );
}
