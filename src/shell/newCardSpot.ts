// Where a new note or document card goes: where it's wanted when that is clear of every screen (and its edge), note and
// card, else the nearest free place, as a duplicate or a paste does (freeSpace.ts, `freeAt`).

import { type Board, NOTE_SIZE, type Note, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { boxesOverlap, freeAt, itemBoxes, noteBox } from './freeSpace.ts';
import { type HeadingAlign, headingBox } from './headings.ts';
import { DOC_HEIGHT, type Heights } from './shapes.ts';
import type { Box } from './viewport.ts';

const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/** Whether `box` lies wholly on one screen's page: a note there is a note about it, not one on its edge. */
function onAScreen(board: Board, sizes: Record<string, Size>, box: Box): boolean {
  return board.frames.some((f) => {
    const s = sizeOf(f, sizes);
    return inside(box, { x: f.x, y: f.y, width: s.width, height: s.height });
  });
}

/** Whether a note with this box would lie wholly on a screen's page or clear of every screen and its label. */
export function acrossNoScreenEdge(board: Board, sizes: Record<string, Size>, box: Box): boolean {
  return (
    onAScreen(board, sizes, box) ||
    !itemBoxes({ ...board, notes: [], docs: [], headings: [] }, sizes).some((s) => boxesOverlap(box, s))
  );
}

/**
 * The top left for a new note wanted at (x, y). A note is drawn turned, so its box is the turned one. It may sit on a
 * screen (that's what notes are for) but never across its edge, and never on a note or a card.
 */
export function freeNoteAt(
  board: Board,
  sizes: Record<string, Size>,
  heights: Heights,
  x: number,
  y: number,
): { x: number; y: number } {
  const box = noteBox({ id: '', x, y, runs: [] } as Note, NOTE_SIZE.height);
  const others = itemBoxes({ ...board, frames: [] }, sizes, heights);
  if (onAScreen(board, sizes, box) && !others.some((o) => boxesOverlap(box, o))) return { x, y };
  const at = freeAt(board, sizes, heights, { from: box, width: box.width, height: box.height, above: 0 });
  return { x: at.x - (box.x - x), y: at.y - (box.y - y) };
}

/** The top left for a new document card wanted at (x, y). */
export function freeDocAt(
  board: Board,
  sizes: Record<string, Size>,
  heights: Heights,
  x: number,
  y: number,
  width: number,
): { x: number; y: number } {
  const from = { x, y, width, height: DOC_HEIGHT };
  return freeAt(board, sizes, heights, { from, width, height: DOC_HEIGHT, above: 0 });
}

/**
 * Where a new heading wanted at (x, y) goes: there when its box is clear of everything at the size it has on the board,
 * else the nearest free place. The point is its top left, or its top right when it grows leftward.
 */
export function freeHeadingAt(
  board: Board,
  sizes: Record<string, Size>,
  heights: Heights,
  want: {
    x: number;
    y: number;
    text: string;
    sub?: string;
    size: Parameters<typeof headingBox>[0]['size'];
    align?: HeadingAlign;
  },
): { x: number; y: number } {
  const box = headingBox(want);
  const at = freeAt(board, sizes, heights, { from: box, width: box.width, height: box.height, above: 0 });
  return { x: at.x + (want.x - box.x), y: at.y };
}
