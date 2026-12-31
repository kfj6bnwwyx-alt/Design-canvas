// Duplicating a screen, a note or a heading: a copy placed at the nearest free place by the original: to its right, else below it,
// else the nearer way round what's in the way, and never over anything.
//
// A document is duplicated from its card's menu, and its copy is a file of its own (a board shows each document once:
// `parseDocCard` drops a second card for the same file). So its card is made here (`docCopy`) only once the server has
// made that file, and ⌘D and the clipboard, which put a copy down at once, leave documents alone.

import {
  type Board,
  type CanvasItem,
  type Doc,
  type FrameModel,
  type Heading,
  NOTE_SIZE,
  type Note,
  newId,
  sizeOf,
} from '../model/board.ts';
import { MAX_BOARD_DOCS, MAX_COORD, MAX_HEADINGS, MAX_NOTES } from '../model/boardParse.ts';
import { freeAt, type NearRequest, nearestFree } from '../model/freeSpace.ts';
import { headingBox } from '../model/headings.ts';
import { DOC_HEIGHT, type Heights } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';

type Sizes = Record<string, Size>;

/** What a duplicate adds to the board. */
export type Duplicate =
  | { kind: 'frame'; frame: FrameModel }
  | { kind: 'note'; note: Note }
  | { kind: 'heading'; heading: Heading };

/** Why nothing more can be added: a board holds as many screens as a saved one keeps (`parseBoard`). */
export const FULL_BOARD = `The board holds at most ${MAX_SCREENS} screens`;
export const FULL_NOTES = `The board holds at most ${MAX_NOTES} notes`;
export const FULL_HEADINGS = `The board holds at most ${MAX_HEADINGS} headings`;
export const FULL_DOCS = `The board holds at most ${MAX_BOARD_DOCS} documents`;
/** Why nothing more goes to the right of it: the board ends there, as far as a saved one can be read. */
export const NO_ROOM = 'No room by it: the board ends there';

/** Whether a thing `width` wide fits at x, inside where a saved board can be read. */
export const fitsAt = (x: number, width: number): boolean => x + width <= MAX_COORD;

/** Whether this kind of thing can be duplicated. */
const canDuplicate = (kind: CanvasItem['kind']): boolean => kind === 'frame' || kind === 'note' || kind === 'heading';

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

/** A copy of a heading, as it reads, beside it: its point is where its box is wanted (`at`, a paste's). */
export function headingCopy(b: Board, h: Heading, sizes: Sizes, heights: Heights, at?: Point): Heading | null {
  const box = headingBox(h);
  const spot = placed(b, sizes, heights, { from: box, width: box.width, height: box.height, above: 0 }, at);
  if (!fitsAt(spot.x, box.width) || !fitsAt(spot.y, box.height)) return null;
  const { id: _id, ...rest } = h;
  return { ...rest, id: newId('h'), x: spot.x + (h.x - box.x), y: spot.y };
}

/** A card like `doc`'s beside it, for the copy of its document in `slug`; null when there's no room by it. */
export function docCopy(b: Board, doc: Doc, slug: string, sizes: Sizes, heights: Heights = {}): Doc | null {
  const height = heights[doc.id] ?? DOC_HEIGHT;
  const from = { x: doc.x, y: doc.y, width: doc.width, height };
  const spot = nearestFree(b, sizes, heights, { from, width: doc.width, height, above: 0 });
  if (!fitsAt(spot.x, doc.width) || !fitsAt(spot.y, height)) return null;
  return { ...doc, id: newId('d'), x: spot.x, y: spot.y, slug };
}

/** Why a document can't be duplicated from its card now; null when it can. */
export function whyNoDocCopy(b: Board, doc: Doc, sizes: Sizes, heights: Heights = {}): string | null {
  if ((b.docs?.length ?? 0) >= MAX_BOARD_DOCS) return FULL_DOCS;
  return docCopy(b, doc, doc.slug, sizes, heights) ? null : NO_ROOM;
}

/**
 * A copy of `item` beside it, or null for what isn't duplicated or isn't on the board, or when a saved board couldn't
 * keep it: past its caps, or with no room to its right (a copy is never stacked at the edge).
 */
export function duplicateOf(b: Board, item: CanvasItem, sizes: Sizes, heights: Heights = {}): Duplicate | null {
  if (item.kind === 'frame') return duplicateFrame(b, item.id, sizes, heights);
  if (item.kind === 'note') return duplicateNote(b, item.id, sizes, heights);
  return item.kind === 'heading' ? duplicateHeading(b, item.id, sizes, heights) : null;
}

function duplicateFrame(b: Board, id: string, sizes: Sizes, heights: Heights): Duplicate | null {
  const frame = b.frames.length < MAX_SCREENS ? b.frames.find((f) => f.id === id) : undefined;
  const copy = frame && frameCopy(b, frame, sizes, heights);
  return copy ? { kind: 'frame', frame: copy } : null;
}

function duplicateNote(b: Board, id: string, sizes: Sizes, heights: Heights): Duplicate | null {
  const note = b.notes.length < MAX_NOTES ? b.notes.find((n) => n.id === id) : undefined;
  const copy = note && noteCopy(b, note, sizes, heights);
  return copy ? { kind: 'note', note: copy } : null;
}

function duplicateHeading(b: Board, id: string, sizes: Sizes, heights: Heights): Duplicate | null {
  const heading = (b.headings?.length ?? 0) < MAX_HEADINGS ? b.headings?.find((h) => h.id === id) : undefined;
  const copy = heading && headingCopy(b, heading, sizes, heights);
  return copy ? { kind: 'heading', heading: copy } : null;
}

/** Why `item` can't be duplicated now, to show on the greyed-out control; null when it can. */
export function whyNotDuplicated(b: Board, item: CanvasItem, sizes: Sizes, heights: Heights = {}): string | null {
  if (item.kind === 'frame' && b.frames.length >= MAX_SCREENS) return FULL_BOARD;
  if (item.kind === 'note' && b.notes.length >= MAX_NOTES) return FULL_NOTES;
  if (item.kind === 'heading' && (b.headings?.length ?? 0) >= MAX_HEADINGS) return FULL_HEADINGS;
  if (!canDuplicate(item.kind)) return "Documents and lines aren't duplicated this way";
  return duplicateOf(b, item, sizes, heights) ? null : NO_ROOM;
}

/** The board with a duplicate on it. */
export function withDuplicate(b: Board, d: Duplicate): Board {
  if (d.kind === 'frame') return { ...b, frames: [...b.frames, d.frame] };
  if (d.kind === 'heading') return { ...b, headings: [...(b.headings ?? []), d.heading] };
  return { ...b, notes: [...b.notes, d.note] };
}

/** The duplicate as something to select. */
export function itemOf(d: Duplicate): CanvasItem {
  if (d.kind === 'frame') return { kind: 'frame', id: d.frame.id };
  return d.kind === 'heading' ? { kind: 'heading', id: d.heading.id } : { kind: 'note', id: d.note.id };
}
