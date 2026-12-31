// Where a heading Claude adds is wanted (add_heading): beside the screen, note or document card it labels, on whichever
// side, or at a spot of open canvas, or in the middle of what the person is looking at. The nearest clear place to that
// (newCardSpot.ts, `freeHeadingAt`) is where it lands.

import { type Board, NOTE_SIZE, sizeOf } from '../model/board.ts';
import { MAX_COORD } from '../model/boardParse.ts';
import { noteBox } from '../model/freeSpace.ts';
import { type HeadingAlign, type HeadingSize, headingBox } from '../model/headings.ts';
import { DOC_HEIGHT, type Heights } from '../model/shapes.ts';
import { type Box, LABEL_SPACE, type Size } from '../model/viewport.ts';
import type { HeadingNear, HeadingSide } from '../shared/headingCommands.ts';
import type { PointRequest } from '../shared/lineCommands.ts';
import { type Found, isError, pointFor, screenFor } from './lineCommands.ts';

type Point = { x: number; y: number };

/** The gap between a thing and the heading beside it. */
const GAP = 80;

/** What a heading says, which is how big the box it takes is. */
interface Words {
  text: string;
  sub?: string;
  size: HeadingSize;
}

/** Where a heading goes, and which way it grows from there. */
export interface HeadingSpot extends Point {
  align?: Extract<HeadingAlign, 'right'>;
}

/** The thing a heading is beside: its box, and how much room above it is taken (a screen's label sits there). */
interface Beside {
  box: Box;
  above: number;
}

function boxNear(board: Board, sizes: Record<string, Size>, heights: Heights, near: HeadingNear): Found<Beside> {
  if ('note' in near) {
    const note = board.notes.find((n) => n.id === near.note && !n.hiddenFromAI);
    if (!note) return { error: `No note ${near.note}. See get_board_notes.` };
    return { box: noteBox(note, heights[note.id] ?? NOTE_SIZE.height), above: 0 };
  }
  if ('doc' in near) {
    const card = board.docs?.find((d) => d.slug === near.doc && !d.hiddenFromAI);
    if (!card) return { error: `The document ${near.doc} has no card on the board. See get_board_notes.` };
    return { box: { x: card.x, y: card.y, width: card.width, height: heights[card.id] ?? DOC_HEIGHT }, above: 0 };
  }
  const frame = screenFor(board, near.page, near.device);
  if (isError(frame)) return frame;
  return { box: { x: frame.x, y: frame.y, ...sizeOf(frame, sizes) }, above: LABEL_SPACE };
}

/**
 * Beside a box on `side`: to its right and level with its top, below it and level with its left, to its left and
 * ending there (so it grows away), or above it, clear of what is drawn above it.
 */
export function placeBeside({ box, above }: Beside, side: HeadingSide | undefined, words: Words): HeadingSpot {
  if (side === 'left') return { x: box.x - GAP, y: box.y, align: 'right' };
  if (side === 'below') return { x: box.x, y: box.y + box.height + GAP };
  if (side === 'above') {
    const { height } = headingBox({ x: 0, y: 0, ...words });
    return { x: box.x, y: box.y - above - GAP - height };
  }
  return { x: box.x + box.width + GAP, y: box.y };
}

/** A spot the board can hold a heading's point at, as a saved board is read, or why not. */
function onTheBoard(spot: Found<Point>): Found<Point> {
  if (isError(spot)) return spot;
  const ok = Math.abs(spot.x) <= MAX_COORD && Math.abs(spot.y) <= MAX_COORD;
  return ok ? spot : { error: "That spot is past the edge of the board. Give a point nearer the screen's corner." };
}

/**
 * The point a heading is wanted at: a spot asked for (a screen's corner plus an offset, its top left), beside what it
 * labels, or with its middle at `center`. Or why there's no such thing on the board.
 */
export function wantedHeadingSpot(
  board: Board,
  sizes: Record<string, Size>,
  request: { near?: HeadingNear; point?: PointRequest },
  words: Words,
  center: Point,
  heights: Heights = {},
): Found<HeadingSpot> {
  if (request.point) return onTheBoard(pointFor(board, request.point));
  if (!request.near) {
    const { width, height } = headingBox({ x: 0, y: 0, ...words });
    return { x: center.x - width / 2, y: center.y - height / 2 };
  }
  const found = boxNear(board, sizes, heights, request.near);
  return isError(found) ? found : placeBeside(found, request.near.side, words);
}
