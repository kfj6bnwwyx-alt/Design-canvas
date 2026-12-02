// Bringing an outline entry into view. The camera and the boxes are the board's own (`selectionBox`, `fitting`); this
// only keeps the item clear of the outline panel floating over the board's left edge.

import type { Board } from './board.ts';
import type { Size } from './camera.ts';
import { itemOf, type OutlineEntry } from './outline.ts';
import { selectionBox } from './selection.ts';
import type { Box, View } from './viewport.ts';

/** How much of the board's left the panel covers, in px: its width and the gap on either side. */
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

/** Where to take the camera for an entry, or null when it isn't on the board. */
export function viewForEntry(
  entry: OutlineEntry,
  board: Board,
  sizes: Record<string, Size>,
  fitTo: (box: Box) => View | null,
): View | null {
  const box = selectionBox(itemOf(entry), board, sizes);
  return box && fitBeside(fitTo, box, OUTLINE_INSET);
}
