// Bringing an outline entry into view. The camera and the boxes are the board's own (`selectionBox`, `fitting`); this
// only keeps the item clear of the outline panel floating over the board's left edge.

import { type Board, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { fitWithHeadings } from './fitWithHeadings.ts';
import { itemOf, type OutlineEntry } from './outline.ts';
import { selectionBox } from './selection.ts';
import type { Box, View } from './viewport.ts';

/** How much of the board's left the panel covers, in px: its width and the gap on either side. */
export const OUTLINE_INSET = 276;

/** The gap either side of the panel, which `OUTLINE_INSET` counts beyond its 252px. */
const OUTLINE_GAP = 24;

/** `OUTLINE_INSET` for the width the panel has been dragged to (`--outline-w`, set on the root by its grabber). */
export function outlineInset(): number {
  if (typeof document === 'undefined') return OUTLINE_INSET;
  const set = Number.parseFloat(document.documentElement.style.getPropertyValue('--outline-w'));
  return Number.isFinite(set) ? set + OUTLINE_GAP : OUTLINE_INSET;
}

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
 * The view panned as little as brings `box` in sight clear of the panel, at the same zoom; null when it is in sight
 * already. A box larger than the room is lined up at its top left.
 */
export function viewShowing(view: View, box: Box, stage: Size, inset: number): View | null {
  const left = box.x * view.z + view.x;
  const top = box.y * view.z + view.y;
  const dx = shiftInto(left, left + box.width * view.z, inset, stage.width);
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

/** The boxes of the board's screens, as they sit in the world. */
export const screenBoxes = (board: Board, sizes: Record<string, Size>): Box[] =>
  board.frames.map((f) => ({ x: f.x, y: f.y, ...sizeOf(f, sizes) }));

/**
 * The view panned right just far enough that no screen is partly under the panel, or null when none is: the panel
 * floats over the board's left edge, and opening it shouldn't leave the first screen half hidden. Only a pan, so
 * the zoom and height stay as the person left them.
 */
export function panClearOfOutline(view: View, screens: Box[], inset: number = outlineInset()): View | null {
  const under = screens
    .map((b) => ({ left: b.x * view.z + view.x, right: (b.x + b.width) * view.z + view.x }))
    .filter((b) => b.right > 0 && b.left < inset);
  if (!under.length) return null;
  return { ...view, x: view.x + inset - Math.min(...under.map((b) => b.left)) };
}

/** Where to take the camera for an entry, or null when it isn't on the board. */
export function viewForEntry(
  entry: OutlineEntry,
  board: Board,
  sizes: Record<string, Size>,
  fitTo: (box: Box) => View | null,
): View | null {
  const item = itemOf(entry);
  return fitWithHeadings(
    (z) => selectionBox(item, board, sizes, z),
    (box) => fitBeside(fitTo, box, outlineInset()),
  );
}
