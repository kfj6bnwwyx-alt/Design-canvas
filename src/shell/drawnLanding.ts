// Whether a drawn screen can go where it was drawn, and the screen it becomes. Nothing is moved to make room: a spot
// with something on it is refused, and says what.

import { type Board, type FrameModel, frameLabel, newId } from '../model/board.ts';
import { MAX_COORD } from '../model/boardParse.ts';
import { boxesOverlap, itemBoxes } from '../model/freeSpace.ts';
import type { Heights } from '../model/shapes.ts';
import { type Box, LABEL_SPACE, type Size } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { Drawn } from './drawnSize.ts';
import { FULL_BOARD } from './duplicates.ts';

export const OFF_BOARD = 'Past the edge of the board';

/** What each of `itemBoxes` is, in its order: screens, notes, documents, headings. */
const itemNames = (board: Board): string[] => [
  ...board.frames.map(frameLabel),
  ...board.notes.map(() => 'a note'),
  ...(board.docs ?? []).map(() => 'a document'),
  ...(board.headings ?? []).map((h) => `the heading “${h.text}”`),
];

const onBoard = ({ x, y, width, height }: Box) =>
  x >= -MAX_COORD && y >= -MAX_COORD && x + width <= MAX_COORD && y + height <= MAX_COORD;

/** Why a screen drawn as `box` can't be added there, or null. Its name takes room above it, as every screen's does. */
export function whyNotHere(board: Board, sizes: Record<string, Size>, heights: Heights, box: Box): string | null {
  if (board.frames.length >= MAX_SCREENS) return FULL_BOARD;
  const taken = { ...box, y: box.y - LABEL_SPACE, height: box.height + LABEL_SPACE };
  if (!onBoard(taken)) return OFF_BOARD;
  const hit = itemBoxes(board, sizes, heights).findIndex((b) => boxesOverlap(taken, b));
  return hit < 0 ? null : `Over ${itemNames(board)[hit]}`;
}

/** The screen a drawing becomes, showing `path`. */
export function drawnFrame({ box, device, height }: Drawn, path: string, name?: string): FrameModel {
  return {
    id: newId('f'),
    path,
    device,
    x: box.x,
    y: box.y,
    ...(height !== undefined && { height }),
    ...(name && { name }),
  };
}
