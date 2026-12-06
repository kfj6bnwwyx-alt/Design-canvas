// Finding room on the board for something new beside something that's there, without covering anything else.

import { type Board, FRAME_GAP, NOTE_ANGLE, NOTE_SIZE, type Note, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { DOC_HEIGHT, type Heights } from './shapes.ts';
import { type Box, LABEL_SPACE } from './viewport.ts';

/** Enough tries to step past any board the canvas would hold. */
const MAX_STEPS = 2000;

/** The box around a note as it's drawn, turned by its angle about its middle. */
export function noteBox(note: Note, height: number): Box {
  const turn = (NOTE_ANGLE * Math.PI) / 180;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  const width = NOTE_SIZE.width * cos + height * sin;
  const tall = NOTE_SIZE.width * sin + height * cos;
  const cx = note.x + NOTE_SIZE.width / 2;
  const cy = note.y + height / 2;
  return { x: cx - width / 2, y: cy - tall / 2, width, height: tall };
}

/** Each screen (with its label), note and document card as a box in world px. */
export function itemBoxes(board: Board, sizes: Record<string, Size>, heights: Heights = {}): Box[] {
  return [
    ...board.frames.map((f) => {
      const s = sizeOf(f, sizes);
      return { x: f.x, y: f.y - LABEL_SPACE, width: s.width, height: s.height + LABEL_SPACE };
    }),
    ...board.notes.map((n) => noteBox(n, heights[n.id] ?? NOTE_SIZE.height)),
    ...(board.docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: heights[d.id] ?? DOC_HEIGHT })),
  ];
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The left edge of the first spot, right of `start`, where a box this wide fits along `top`..`top + height`. */
function firstFreeX(boxes: Box[], start: number, top: number, width: number, height: number): number {
  let x = start;
  for (let step = 0; step < MAX_STEPS; step++) {
    const spot = { x, y: top, width, height };
    const hit = boxes.filter((b) => overlaps(spot, b));
    if (!hit.length) return x;
    x = Math.max(...hit.map((b) => b.x + b.width)) + FRAME_GAP;
  }
  return x;
}

export interface RowRequest {
  /** What the row starts beside: it goes to its right, top-aligned with it. */
  after: Box;
  /** Each new thing's width, in order. */
  widths: number[];
  /** The tallest of them. */
  height: number;
  /** Room above each, such as a screen's label. Default: a screen's. */
  above?: number;
}

/** The x of each of a row of new things placed beside `after`, clear of everything on the board. */
export function freeRow(board: Board, sizes: Record<string, Size>, heights: Heights, row: RowRequest): number[] {
  const above = row.above ?? LABEL_SPACE;
  const total = row.widths.reduce((sum, w) => sum + w, 0) + FRAME_GAP * Math.max(0, row.widths.length - 1);
  const start = firstFreeX(
    itemBoxes(board, sizes, heights),
    row.after.x + row.after.width + FRAME_GAP,
    row.after.y - above,
    total,
    row.height + above,
  );
  let x = start;
  return row.widths.map((w) => {
    const at = x;
    x += w + FRAME_GAP;
    return at;
  });
}

export const boxesOverlap = overlaps;

/** What a layout of `own` screens must not cover: every other screen, note and card on the board. */
export function obstaclesFor(board: Board, sizes: Record<string, Size>, heights: Heights, own: Set<string>): Box[] {
  const others = { ...board, frames: board.frames.filter((f) => !own.has(f.id)) };
  return itemBoxes(others, sizes, heights);
}

/** Whether none of these screens covers anything else on the board: a screen, note or card. */
export function clearOfOthers(
  board: Board,
  ids: Iterable<string>,
  sizes: Record<string, Size>,
  heights: Heights = {},
): boolean {
  const boxes = itemBoxes(board, sizes, heights);
  return [...ids].every((id) => {
    const at = board.frames.findIndex((f) => f.id === id);
    return at < 0 || boxes.every((b, i) => i === at || !overlaps(boxes[at], b));
  });
}
