// Where a note Claude adds is wanted: beside the screen it's about, or in the middle of what the person is looking at.
// The nearest free spot to that (noteSpot.ts) is where it lands.

import type { AddNoteRequest } from '../shared/noteCommands.ts';
import { type Board, NOTE_SIZE, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { isError, screenFor } from './lineCommands.ts';

type Point = { x: number; y: number };

/** The gap between a screen and the note beside it. */
const BESIDE = 40;

/** The top left a note is wanted at: beside its screen, or with its middle at `center`. Or why there's no such screen. */
export function wantedSpot(
  board: Board,
  sizes: Record<string, Size>,
  near: AddNoteRequest['near'],
  center: Point,
): Point | { error: string } {
  if (!near) return { x: center.x - NOTE_SIZE.width / 2, y: center.y - NOTE_SIZE.height / 2 };
  const frame = screenFor(board, near.page, near.device);
  if (isError(frame)) return frame;
  return { x: frame.x + sizeOf(frame, sizes).width + BESIDE, y: frame.y };
}
