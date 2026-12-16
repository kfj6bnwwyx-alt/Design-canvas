// Where a card for an existing document goes: beside the screens it's about, or where a new note would go, moved to
// the nearest spot nothing else on the board covers.

import { samePage } from '../shared/paths.ts';
import { type Board, DOC_WIDTH, FRAME_GAP, type FrameModel, frameLabel, NOTE_SIZE, sizeOf } from './board.ts';
import type { Size } from './camera.ts';
import { headingBox } from './headings.ts';
import { DOC_HEIGHT, type Point } from './shapes.ts';
import { type Box, LABEL_SPACE } from './viewport.ts';

/** Room kept clear around a new card, so it doesn't sit flush against what's beside it. */
const GAP = 40;
/** How many card-sized steps out from the first spot to look for a free one. */
const REACH = 6;

const CARD = { width: DOC_WIDTH.default, height: DOC_HEIGHT };
const STEP = { x: CARD.width + GAP, y: CARD.height + GAP };

const distance = ([i, j]: [number, number]) => Math.hypot(i * STEP.x, j * STEP.y);

/**
 * Steps out from the first spot, nearest first: rows and columns of whole cards, so cards placed in turn line up. Of
 * two as near, below comes before above and right before left, the way a board is read and grows.
 */
const OFFSETS: [number, number][] = Array.from({ length: (2 * REACH + 1) ** 2 }, (_, k): [number, number] => [
  (k % (2 * REACH + 1)) - REACH,
  Math.floor(k / (2 * REACH + 1)) - REACH,
]).sort((a, b) => distance(a) - distance(b) || b[1] - a[1] || b[0] - a[0]);

/** What's on the board, as boxes; a card not yet measured counts at its default height. */
function boxesOf(board: Board, sizes: Record<string, Size>): Box[] {
  return [
    ...board.frames.map((f) => {
      const s = sizeOf(f, sizes);
      return { x: f.x, y: f.y - LABEL_SPACE, width: s.width, height: s.height + LABEL_SPACE };
    }),
    ...board.notes.map((n) => ({ x: n.x, y: n.y, ...NOTE_SIZE })),
    ...(board.docs ?? []).map((d) => ({ x: d.x, y: d.y, width: d.width, height: DOC_HEIGHT })),
    ...(board.headings ?? []).map(headingBox),
  ];
}

const clashes = (a: Box, b: Box) =>
  a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;

/** The screens a document's `about` names: by the page they show, or by their name. */
export function screensAbout(frames: FrameModel[], about: string[]): FrameModel[] {
  const names = new Set(about.map((a) => a.trim().toLowerCase()));
  return frames.filter(
    (f) => about.some((a) => a.startsWith('/') && samePage(a, f.path)) || names.has(frameLabel(f).toLowerCase()),
  );
}

/** Where to start looking: to the right of the screens it's about, else centred on `center`. */
function startOf(board: Board, sizes: Record<string, Size>, about: string[], center: Point): Point {
  const near = screensAbout(board.frames, about);
  if (!near.length) return { x: center.x - CARD.width / 2, y: center.y - CARD.height / 2 };
  return {
    x: Math.max(...near.map((f) => f.x + sizeOf(f, sizes).width)) + FRAME_GAP,
    y: Math.min(...near.map((f) => f.y)),
  };
}

/**
 * The top-left of a new card for a document about `about`: beside those screens if any are on the board, else at
 * `center` (the middle of the view, where a new note goes), moved to the nearest spot clear of everything there.
 * When nothing near is clear, the first spot, overlapping, is better than one far out of sight.
 */
export function docSpot(board: Board, sizes: Record<string, Size>, about: string[], center: Point): Point {
  const start = startOf(board, sizes, about, center);
  const boxes = boxesOf(board, sizes);
  for (const [i, j] of OFFSETS) {
    const spot = { x: start.x + i * STEP.x, y: start.y + j * STEP.y };
    if (!boxes.some((b) => clashes({ ...spot, ...CARD }, b))) return spot;
  }
  return start;
}
