// Finding room on the board for something new beside something that's there, without covering anything else.

import { type Board, FRAME_GAP, NOTE_ANGLE, NOTE_SIZE, type Note, sizeOf } from './board.ts';
import { MAX_COORD } from './boardParse.ts';
import type { Size } from './camera.ts';
import { headingBox } from './headings.ts';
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

/** Each screen (with its label), note, document card and heading as a box in world px. */
export function itemBoxes(board: Board, sizes: Record<string, Size>, heights: Heights = {}): Box[] {
  return [
    ...board.frames.map((f) => {
      const s = sizeOf(f, sizes);
      return { x: f.x, y: f.y - LABEL_SPACE, width: s.width, height: s.height + LABEL_SPACE };
    }),
    ...board.notes.map((n) => noteBox(n, heights[n.id] ?? NOTE_SIZE.height)),
    ...(board.docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: heights[d.id] ?? DOC_HEIGHT })),
    ...(board.headings ?? []).map(headingBox),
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

/** The top of the first spot, below `start`, where a box this size fits at `left`. */
function firstFreeY(boxes: Box[], left: number, start: number, width: number, height: number): number {
  let top = start;
  for (let step = 0; step < MAX_STEPS; step++) {
    const spot = { x: left, y: top, width, height };
    const hit = boxes.filter((b) => overlaps(spot, b));
    if (!hit.length) return top;
    top = Math.max(...hit.map((b) => b.y + b.height)) + FRAME_GAP;
  }
  return top;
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

export interface NearRequest {
  /** What the new thing goes beside: its box, as drawn (a screen's without its label). */
  from: Box;
  width: number;
  height: number;
  /** Room above it, such as a screen's label. Default: a screen's. */
  above?: number;
}

/**
 * The top left of the nearest free place for a new thing by `from`, never over anything: to its right if that is free,
 * else below it, else the nearer of going on right along that row and down along that column.
 */
export function nearestFree(
  board: Board,
  sizes: Record<string, Size>,
  heights: Heights,
  req: NearRequest,
): { x: number; y: number } {
  const above = req.above ?? LABEL_SPACE;
  const boxes = itemBoxes(board, sizes, heights);
  // A spot past the end of the board that a saved one can be read from isn't one: the copy would be refused there.
  const onBoard = (x: number, y: number) => x + req.width <= MAX_COORD && y + req.height <= MAX_COORD;
  const fits = (x: number, y: number) =>
    onBoard(x, y) && !boxes.some((b) => overlaps({ x, y: y - above, width: req.width, height: req.height + above }, b));
  const rightX = req.from.x + req.from.width + FRAME_GAP;
  const belowY = req.from.y + req.from.height + FRAME_GAP + above;
  if (fits(rightX, req.from.y)) return { x: rightX, y: req.from.y };
  if (fits(req.from.x, belowY)) return { x: req.from.x, y: belowY };
  const onRight = firstFreeX(boxes, rightX, req.from.y - above, req.width, req.height + above);
  const down = firstFreeY(boxes, req.from.x, belowY - above, req.width, req.height + above) + above;
  const right = { x: onRight, y: req.from.y };
  const below = { x: req.from.x, y: down };
  // Each way round counts only if it ends on the board; with neither on it, the nearer is returned and refused by the caller.
  const rightOk = onBoard(right.x, right.y);
  const belowOk = onBoard(below.x, below.y);
  if (rightOk !== belowOk) return rightOk ? right : below;
  return onRight - rightX <= down - belowY ? right : below;
}

/**
 * The top left for a new thing wanted at `req.from`'s corner: exactly there when it's clear of everything on the board and
 * on it, else the nearest free place by it (`nearestFree`). For a paste at the pointer.
 */
export function freeAt(board: Board, sizes: Record<string, Size>, heights: Heights, req: NearRequest) {
  const above = req.above ?? LABEL_SPACE;
  const { x, y } = req.from;
  const box = { x, y: y - above, width: req.width, height: req.height + above };
  const clear =
    x + req.width <= MAX_COORD &&
    y + req.height <= MAX_COORD &&
    !itemBoxes(board, sizes, heights).some((b) => overlaps(box, b));
  return clear ? { x, y } : nearestFree(board, sizes, heights, req);
}
