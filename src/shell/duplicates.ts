// Duplicating a screen or a note: a copy placed at the nearest free place by the original: to its right, else below it,
// else the nearer way round what's in the way, and never over anything.
//
// A document card isn't duplicated: a board shows each document once (`parseDocCard` drops a second card for the same
// file), and a copy of the file is a new document that would then go its own way, which belongs to the document
// itself rather than to its place on the board.

import { MAX_SCREENS } from '../shared/proposal.ts';
import { type Board, type CanvasItem, type FrameModel, NOTE_SIZE, type Note, newId, sizeOf } from './board.ts';
import { MAX_COORD, MAX_NOTES } from './boardParse.ts';
import type { Size } from './camera.ts';
import { freeAt, type NearRequest, nearestFree } from './freeSpace.ts';
import type { Heights } from './shapes.ts';

type Sizes = Record<string, Size>;

/** What a duplicate adds to the board. */
export type Duplicate = { kind: 'frame'; frame: FrameModel } | { kind: 'note'; note: Note };

/** Why nothing more can be added: a board holds as many screens as a saved one keeps (`parseBoard`). */
export const FULL_BOARD = `The board holds at most ${MAX_SCREENS} screens`;
export const FULL_NOTES = `The board holds at most ${MAX_NOTES} notes`;
/** Why nothing more goes to the right of it: the board ends there, as far as a saved one can be read. */
export const NO_ROOM = 'No room by it: the board ends there';

/** Whether a thing `width` wide fits at x, inside where a saved board can be read. */
export const fitsAt = (x: number, width: number): boolean => x + width <= MAX_COORD;

/** Whether this kind of thing can be duplicated. */
const canDuplicate = (kind: CanvasItem['kind']): boolean => kind === 'frame' || kind === 'note';

interface Point {
  x: number;
  y: number;
}

/** Where a copy goes: by the original, or, for a paste, at `at` if it's free there, else the nearest free place by it. */
const placed = (b: Board, sizes: Sizes, heights: Heights, req: NearRequest, at?: Point) =>
  at
    ? freeAt(b, sizes, heights, { ...req, from: { ...req.from, x: at.x, y: at.y } })
    : nearestFree(b, sizes, heights, req);

/**
 * A copy of a screen: the same page, size, height and name, as an ordinary screen. Its place in a choice, its variant
 * (name and edits), its size set and its sign-off are the original's own and stay with it.
 */
export function frameCopy(b: Board, frame: FrameModel, sizes: Sizes, heights: Heights, at?: Point): FrameModel | null {
  const size = sizeOf(frame, sizes);
  const spot = placed(
    b,
    sizes,
    heights,
    {
      from: { x: frame.x, y: frame.y, width: size.width, height: size.height },
      width: size.width,
      height: size.height,
    },
    at,
  );
  if (!fitsAt(spot.x, size.width) || !fitsAt(spot.y, size.height)) return null;
  // A variant's edits stay with it, so its copy is the plain page under the screen's own name, not the variant's.
  const { name } = frame;
  return {
    id: newId('f'),
    path: frame.path,
    device: frame.device,
    x: spot.x,
    y: spot.y,
    ...(frame.height && { height: frame.height }),
    ...(name && { name }),
  };
}

export function noteCopy(b: Board, note: Note, sizes: Sizes, heights: Heights, at?: Point): Note | null {
  const height = heights[note.id] ?? NOTE_SIZE.height;
  const spot = placed(
    b,
    sizes,
    heights,
    { from: { x: note.x, y: note.y, width: NOTE_SIZE.width, height }, width: NOTE_SIZE.width, height, above: 0 },
    at,
  );
  if (!fitsAt(spot.x, NOTE_SIZE.width) || !fitsAt(spot.y, height)) return null;
  return {
    id: newId('n'),
    x: spot.x,
    y: spot.y,
    runs: note.runs.map((r) => ({ ...r })),
    ...(note.hiddenFromAI && { hiddenFromAI: true }),
  };
}

/**
 * A copy of `item` beside it, or null for what isn't duplicated or isn't on the board, or when a saved board couldn't
 * keep it: past its caps, or with no room to its right (a copy is never stacked at the edge).
 */
export function duplicateOf(b: Board, item: CanvasItem, sizes: Sizes, heights: Heights = {}): Duplicate | null {
  if (item.kind === 'frame') {
    const frame = b.frames.length < MAX_SCREENS ? b.frames.find((f) => f.id === item.id) : undefined;
    const copy = frame && frameCopy(b, frame, sizes, heights);
    return copy ? { kind: 'frame', frame: copy } : null;
  }
  if (item.kind === 'note') {
    const note = b.notes.length < MAX_NOTES ? b.notes.find((n) => n.id === item.id) : undefined;
    const copy = note && noteCopy(b, note, sizes, heights);
    return copy ? { kind: 'note', note: copy } : null;
  }
  return null;
}

/** Why `item` can't be duplicated now, to show on the greyed-out control; null when it can. */
export function whyNotDuplicated(b: Board, item: CanvasItem, sizes: Sizes, heights: Heights = {}): string | null {
  if (item.kind === 'frame' && b.frames.length >= MAX_SCREENS) return FULL_BOARD;
  if (item.kind === 'note' && b.notes.length >= MAX_NOTES) return FULL_NOTES;
  if (!canDuplicate(item.kind)) return "Documents and lines aren't duplicated";
  return duplicateOf(b, item, sizes, heights) ? null : NO_ROOM;
}

/** The board with a duplicate on it. */
export const withDuplicate = (b: Board, d: Duplicate): Board =>
  d.kind === 'frame' ? { ...b, frames: [...b.frames, d.frame] } : { ...b, notes: [...b.notes, d.note] };

/** The duplicate as something to select. */
export const itemOf = (d: Duplicate): CanvasItem =>
  d.kind === 'frame' ? { kind: 'frame', id: d.frame.id } : { kind: 'note', id: d.note.id };
