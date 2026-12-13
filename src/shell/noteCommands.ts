// Where a note Claude adds is wanted: beside the screen, note or document card it's about (to its right, or below it),
// or in the middle of what the person is looking at. The nearest free spot to that (noteSpot.ts) is where it lands.

import type { PointRequest } from '../shared/lineCommands.ts';
import type { AddNoteRequest, NoteNear, NoteSide } from '../shared/noteCommands.ts';
import { type Board, NOTE_SIZE, sizeOf } from './board.ts';
import { MAX_COORD } from './boardParse.ts';
import type { Size } from './camera.ts';
import { noteBox } from './freeSpace.ts';
import { type Found, isError, pointFor, screenFor } from './lineCommands.ts';
import { DOC_HEIGHT, type Heights } from './shapes.ts';
import type { Box } from './viewport.ts';

type Point = { x: number; y: number };

/** The gap between a thing and the note beside it. */
const BESIDE = 40;

/** Where a note goes beside a box: its top at the box's top, or its left at the box's left. */
function beside(box: Box, side: NoteSide | undefined): Point {
  return side === 'below' ? { x: box.x, y: box.y + box.height + BESIDE } : { x: box.x + box.width + BESIDE, y: box.y };
}

function besideScreen(
  board: Board,
  sizes: Record<string, Size>,
  near: { page: string; device?: string; side?: NoteSide },
) {
  const frame = screenFor(board, near.page, near.device);
  if (isError(frame)) return frame;
  return beside({ x: frame.x, y: frame.y, ...sizeOf(frame, sizes) }, near.side);
}

/** A note kept from Claude is as good as not there, as it is for get_board_notes. */
function besideNote(board: Board, heights: Heights, near: { note: string; side?: NoteSide }): Found<Point> {
  const note = board.notes.find((n) => n.id === near.note && !n.hiddenFromAI);
  if (!note) return { error: `No note ${near.note}. See get_board_notes.` };
  // The note is drawn turned a little, so what it sits beside is its box as drawn; it starts level with the note itself.
  const box = noteBox(note, heights[note.id] ?? NOTE_SIZE.height);
  const spot = beside(box, near.side);
  return near.side === 'below' ? { x: note.x, y: spot.y } : { x: spot.x, y: note.y };
}

function besideDoc(board: Board, heights: Heights, near: { doc: string; side?: NoteSide }): Found<Point> {
  const card = board.docs?.find((d) => d.slug === near.doc && !d.hiddenFromAI);
  if (!card) return { error: `The document ${near.doc} has no card on the board. See get_board_notes.` };
  return beside({ x: card.x, y: card.y, width: card.width, height: heights[card.id] ?? DOC_HEIGHT }, near.side);
}

function besideThing(board: Board, sizes: Record<string, Size>, heights: Heights, near: NoteNear): Found<Point> {
  if ('note' in near) return besideNote(board, heights, near);
  if ('doc' in near) return besideDoc(board, heights, near);
  return besideScreen(board, sizes, near);
}

/** A spot the board can hold a note at, as a saved board is read (|coordinate| up to MAX_COORD), or why not. */
function onTheBoard(spot: Found<Point>): Found<Point> {
  if (isError(spot)) return spot;
  const inside = (v: number, size: number) => Math.abs(v) <= MAX_COORD && v + size <= MAX_COORD;
  const ok = inside(spot.x, NOTE_SIZE.width) && inside(spot.y, NOTE_SIZE.height);
  return ok ? spot : { error: "That spot is past the edge of the board. Give a point nearer the screen's corner." };
}

/**
 * The top left a note is wanted at: at the spot asked for (a screen's corner plus an offset), beside what it is about,
 * or with its middle at `center`. Or why there's no such thing on the board. `heights` are the cards' heights as drawn,
 * which a note or a document's card grows to.
 */
export function wantedSpot(
  board: Board,
  sizes: Record<string, Size>,
  near: AddNoteRequest['near'],
  center: Point,
  heights: Heights = {},
  point?: PointRequest,
): Found<Point> {
  if (point) return onTheBoard(pointFor(board, point));
  if (!near) return { x: center.x - NOTE_SIZE.width / 2, y: center.y - NOTE_SIZE.height / 2 };
  return besideThing(board, sizes, heights, near);
}

/** Where a note asked for at `point` (wanted at `spot`) went, as an offset from the screen's corner; none if it's there. */
export function placedAt(point: PointRequest, spot: Point, note: Point): Point | undefined {
  const moved = Math.abs(note.x - spot.x) > 0.5 || Math.abs(note.y - spot.y) > 0.5;
  return moved ? { x: point.x + (note.x - spot.x), y: point.y + (note.y - spot.y) } : undefined;
}
