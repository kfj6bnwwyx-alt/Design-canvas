// What the board makes for an add or an arrange, from the board as it stands: the plain half of useBoard.ts. The `track`
// callbacks are told what was placed, so the screens the canvas laid out can be laid out again when their pages turn out
// another height (usePlacedScreens.ts).

import type { NewScreen } from '../model/addPages.ts';
import { type Board, DOC_WIDTH, type Doc, type FrameModel, type Heading, type Note } from '../model/board.ts';
import { arrangeWith, cornerOf, newScreensAt } from '../model/boardArrange.ts';
import { newDoc, newHeading, newNote } from '../model/boardChanges.ts';
import { obstaclesFor } from '../model/freeSpace.ts';
import { type Rider, ridersOf, withRidersAt } from '../model/headingRiders.ts';
import { DEFAULT_HEADING_SIZE, type HeadingAlign, type HeadingSize, headingBox } from '../model/headings.ts';
import { acrossNoScreenEdge, freeDocAt, freeHeadingAt, freeNoteAt } from '../model/newCardSpot.ts';
import { freeNoteSpot, type NoteView } from '../model/noteSpot.ts';
import type { Riding } from '../model/placed.ts';
import { type SizeRow, sizeRow } from '../model/sizeSets.ts';
import { tidyWith } from '../model/tidyGrid.ts';
import type { Box, Size } from '../model/viewport.ts';
import type { ArrangeRequest } from '../shared/screenCommands.ts';
import { cardHeights } from './cardHeights.ts';

type Sizes = Record<string, Size>;

/** A note wanted at x, y, moved to the nearest spot in sight and not on top of anything. */
export function noteNear(b: Board, sizes: Sizes, x: number, y: number, view?: NoteView): Note {
  const heights = cardHeights.all();
  // The screen-edge rule of `freeNoteAt` goes into the search: applied after it, it could move the note out of sight.
  const sight = view && { ...view, allows: (box: Box) => acrossNoScreenEdge(b, sizes, box) };
  const wanted = freeNoteSpot(b, heights, x, y, sight);
  const at = freeNoteAt(b, sizes, heights, wanted.x, wanted.y);
  return newNote(at.x, at.y);
}

/** A heading wanted at x, y (its top left, or top right with `align: 'right'`), moved to the nearest free spot. */
export function headingAt(
  b: Board,
  sizes: Sizes,
  x: number,
  y: number,
  more: { text?: string; sub?: string; size?: HeadingSize; align?: HeadingAlign } = {},
): Heading {
  const want = {
    x,
    y,
    text: more.text ?? 'Heading',
    sub: more.sub,
    size: more.size ?? DEFAULT_HEADING_SIZE,
    align: more.align,
  };
  const at = freeHeadingAt(b, sizes, cardHeights.all(), want);
  return newHeading(at.x, at.y, { ...more, text: want.text });
}

/** A card for the document in `slug`, its top left at x, y or the nearest spot clear of what's there. */
export function docAt(b: Board, sizes: Sizes, x: number, y: number, slug: string): Doc {
  const at = freeDocAt(b, sizes, cardHeights.all(), x, y, DOC_WIDTH.default);
  return newDoc(at.x, at.y, slug);
}

/** Several new screens placed together, and told to `track`. */
export function screensAdded(
  b: Board,
  pageSizes: Sizes,
  screens: NewScreen[],
  track: (frames: FrameModel[], origin: { x: number; y: number }) => void,
): FrameModel[] {
  const { frames, origin } = newScreensAt(b, pageSizes, screens, cardHeights.all());
  track(frames, origin);
  return frames;
}

/** `source`'s page at these sizes in a row beside it, told to `track`. */
export function sizesAdded(
  b: Board,
  source: FrameModel,
  devices: string[],
  pageSizes: Sizes,
  track: (row: FrameModel[], from: FrameModel) => void,
): SizeRow {
  const from = b.frames.find((f) => f.id === source.id) ?? source;
  const row = sizeRow(b, from, devices, pageSizes, cardHeights.all());
  track(row.frames, from);
  return row;
}

/** The board with its screens laid out as asked, told to `track`, and the headings that name them carried along. */
export function arrangedBoard(
  b: Board,
  pageSizes: Sizes,
  request: ArrangeRequest,
  track: (frames: FrameModel[], origin: { x: number; y: number }, riding: Riding) => void,
): Board {
  const everyScreen = new Set(b.frames.map((f) => f.id));
  const { riders, staying } = headingsOf(b, pageSizes);
  const around = obstaclesFor({ ...b, headings: staying }, pageSizes, cardHeights.all(), everyScreen);
  const origin = cornerOf(b.frames);
  const out = arrangeWith(b.frames, pageSizes, request, { obstacles: around, origin, riders });
  track(out.frames, origin, { riders, at: Object.fromEntries(out.headings) });
  return { ...b, frames: out.frames, ...(b.headings && { headings: withRidersAt(b.headings, out.headings) }) };
}

/** The board tidied up (tidyGrid.ts), the headings that name its screens carried along and its rows clear of the rest. */
export function tidiedBoard(b: Board, pageSizes: Sizes, max?: number): Board {
  const { riders, staying } = headingsOf(b, pageSizes);
  const out = tidyWith(b.frames, pageSizes, { riders, obstacles: staying.map(headingBox) }, max);
  return { ...b, frames: out.frames, ...(b.headings && { headings: withRidersAt(b.headings, out.headings) }) };
}

/** Which headings name screens and ride with them, and which stay. */
function headingsOf(b: Board, pageSizes: Sizes): { riders: Rider[]; staying: Heading[] } {
  const riders = ridersOf(b.headings, b.frames, pageSizes);
  const riding = new Set(riders.map((r) => r.id));
  return { riders, staying: (b.headings ?? []).filter((h) => !riding.has(h.id)) };
}
