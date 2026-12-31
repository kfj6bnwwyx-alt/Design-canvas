// Laying screens out in a grid, to be looked at or shown to people.

import { type Board, deviceOf, FRAME_GAP, type FrameModel, sizeOf } from '../model/board.ts';
import { screenOnPage, withFrame } from '../model/boardChanges.ts';
import { obstaclesFor, boxesOverlap as overlaps } from '../model/freeSpace.ts';
import type { Heights } from '../model/shapes.ts';
import { type Box, LABEL_SPACE, type Size } from '../model/viewport.ts';
import { pageKey, samePage } from '../shared/paths.ts';
import type { ArrangeRequest } from '../shared/screenCommands.ts';
import { componentKey } from '../shared/stories.ts';
import type { NewScreen } from './addPages.ts';
import { type Rider, riderAt, riderBox } from './headingRiders.ts';

interface Point {
  x: number;
  y: number;
}

/** Rows sit further apart than columns, so that each reads as one thing. */
export const ROW_GAP = FRAME_GAP * 2;

/** A row by page: a story's is its component's, so its states sit side by side. No page's path starts like that. */
function rowKey(path: string): string {
  const component = componentKey(path);
  return component === null ? pageKey(path) : `story:${component}`;
}

/** The keys of the pages in the order asked for, then any others in the order they first come. */
function pageOrder(frames: FrameModel[], keyOf: (path: string) => string, asked: string[] = []): string[] {
  const order = new Set<string>();
  for (const page of asked) if (frames.some((f) => samePage(f.path, page))) order.add(keyOf(page));
  for (const f of frames) order.add(keyOf(f.path));
  return [...order];
}

const deviceOrder = (frames: FrameModel[]) =>
  [...new Set(frames.map((f) => f.device))].sort((a, b) => {
    const width = (d: string) => deviceOf(frames.find((f) => f.device === d) as FrameModel).width;
    return width(b) - width(a);
  });

interface Cell {
  frame: FrameModel;
  row: number;
  column: number;
  /** A row of a component's stories, whose columns are its own. */
  sheet: boolean;
}

/** The first screen of each size set, which the rest of the set follow into a row. A screen on its own leads itself. */
function setLeaders(frames: FrameModel[]): (f: FrameModel) => FrameModel {
  const first = new Map<string, FrameModel>();
  for (const f of frames) if (f.sizeSet && !first.has(f.sizeSet)) first.set(f.sizeSet, f);
  return (f) => (f.sizeSet ? (first.get(f.sizeSet) ?? f) : f);
}

interface Placing {
  rowOf: (f: FrameModel) => number;
  columnOf: (f: FrameModel) => number;
}

/** The columns of some of the frames. A second screen in one place gets a column of its own beside the first. */
function columnsOf(frames: FrameModel[], { rowOf, columnOf }: Placing) {
  const taken = new Map<string, number>();
  const keyed = frames.map((frame) => {
    const place = `${rowOf(frame)}:${columnOf(frame)}`;
    const nth = taken.get(place) ?? 0;
    taken.set(place, nth + 1);
    return { frame, row: rowOf(frame), base: columnOf(frame), nth };
  });
  const columns = [...new Set(keyed.map((k) => `${k.base}:${k.nth}`))].sort((a, b) => {
    const [ab, an] = a.split(':').map(Number);
    const [bb, bn] = b.split(':').map(Number);
    return ab - bb || an - bn;
  });
  return keyed.map(({ frame, row, base, nth }) => ({ frame, row, column: columns.indexOf(`${base}:${nth}`) }));
}

/**
 * Which row and column each frame goes in. A second screen of a page at one size, such as a variant, gets a column
 * of its own beside the first. By page, rows of stories have columns apart from the pages', so that a component's many
 * states don't spread a page's sizes apart.
 */
function cellsOf(frames: FrameModel[], { by, pages }: ArrangeRequest): Cell[] {
  const keyOf = by === 'page' ? rowKey : pageKey;
  const pageList = pageOrder(frames, keyOf, pages);
  const indexOfPage = (f: FrameModel) => pageList.indexOf(keyOf(f.path));
  const leader = setLeaders(frames);
  const isSheet = (f: FrameModel) => by === 'page' && componentKey(leader(f).path) !== null;
  return [false, true].flatMap((sheet) => {
    const own = frames.filter((f) => isSheet(f) === sheet);
    const devices = deviceOrder(own);
    const rowOfOwn = (f: FrameModel) => (by === 'page' ? indexOfPage(f) : devices.indexOf(f.device));
    // A size set shares one row, the row of its first screen. Rows by size are what was asked for, so sets split there.
    const rowOf = (f: FrameModel) => (by === 'page' ? rowOfOwn(leader(f)) : rowOfOwn(f));
    const columnOf = (f: FrameModel) => (by === 'page' ? devices.indexOf(f.device) : indexOfPage(f));
    return columnsOf(own, { rowOf, columnOf }).map((cell) => ({ ...cell, sheet }));
  });
}

/** Where each of a run of sizes starts, given the biggest thing in each. */
function offsets(biggest: Map<number, number>, gap: number): Map<number, number> {
  const at = new Map<number, number>();
  let next = 0;
  for (const i of [...biggest.keys()].sort((a, b) => a - b)) {
    at.set(i, next);
    next += (biggest.get(i) ?? 0) + gap;
  }
  return at;
}

const growTo = (map: Map<number, number>, key: number, size: number) => {
  map.set(key, Math.max(map.get(key) ?? 0, size));
};

/** The lowest y at or below `from` where a row's top can be and none of its boxes (placed relative to it) covers an obstacle. */
function clearRowY(from: number, row: Box[], obstacles: Box[]): number {
  let y = from;
  for (let again = true; again; ) {
    const hits = obstacles.filter((o) => row.some((b) => overlaps({ ...b, y: y + b.y }, o)));
    again = hits.length > 0;
    if (again) y = Math.max(...hits.map((o) => o.y + o.height)) + FRAME_GAP;
  }
  return y;
}

/** Each frame's distance from the grid's left edge: its column's, among the columns of its kind. */
function offsetsAlong(cells: Cell[], sizes: Record<string, Size>): Map<string, number> {
  const along = new Map<string, number>();
  for (const sheet of [false, true]) {
    const own = cells.filter((c) => c.sheet === sheet);
    const widths = new Map<number, number>();
    for (const { frame, column } of own) growTo(widths, column, sizeOf(frame, sizes).width);
    const xs = offsets(widths, FRAME_GAP);
    for (const { frame, column } of own) along.set(frame.id, xs.get(column) ?? 0);
  }
  return along;
}

/** The top left corner of a set of frames. */
export const cornerOf = (frames: FrameModel[]): Point => ({
  x: Math.min(...frames.map((f) => f.x)),
  y: Math.min(...frames.map((f) => f.y)),
});

/** How far a row's boxes reach above its top beyond a screen's label: a heading over the row. */
const reachAbove = (boxes: Box[]) => Math.max(0, -LABEL_SPACE - Math.min(...boxes.map((b) => b.y)));

/** How far below its top a row takes room: its tallest box (a screen's with its label), or the lowest that reaches. */
const reachBelow = (boxes: Box[]) => Math.max(...boxes.map((b) => Math.max(b.height, b.y + b.height)));

/**
 * Where each row starts: a row's own height below the one before, or further down to go clear of `obstacles`. A row
 * whose boxes reach higher than its screens' labels (a heading over it) starts lower by that much.
 */
export function rowTops(rows: Map<number, Box[]>, top: number, obstacles: Box[]): Map<number, number> {
  const at = new Map<number, number>();
  let next = top;
  for (const i of [...rows.keys()].sort((a, b) => a - b)) {
    const boxes = rows.get(i) ?? [];
    const y = clearRowY(next + (at.size ? reachAbove(boxes) : 0), boxes, obstacles);
    at.set(i, y);
    next = y + reachBelow(boxes) + ROW_GAP;
  }
  return at;
}

/** Each laid-out screen's row and x, for putting the headings that ride with them. */
export interface Laid {
  rowOf: Map<string, number>;
  xOf: Map<string, number>;
}

/** The left edge of each row. */
function rowLefts({ rowOf, xOf }: Laid): Map<number, number> {
  const lefts = new Map<number, number>();
  for (const [id, row] of rowOf) lefts.set(row, Math.min(lefts.get(row) ?? Number.POSITIVE_INFINITY, xOf.get(id) ?? 0));
  return lefts;
}

/** `rows` with the boxes of the headings that ride with their screens. */
export function withRiderBoxes(rows: Map<number, Box[]>, laid: Laid, riders: Rider[]): Map<number, Box[]> {
  const lefts = rowLefts(laid);
  const out = new Map(rows);
  for (const r of riders) {
    const row = laid.rowOf.get(r.frame);
    if (row === undefined) continue;
    const box = riderBox(r, { x: laid.xOf.get(r.frame) ?? 0, left: lefts.get(row) ?? 0 });
    out.set(row, [...(out.get(row) ?? []), box]);
  }
  return out;
}

/** Where each rider goes once the rows have their tops. */
export function ridersPlaced(
  laid: Laid,
  tops: Map<number, number>,
  riders: Rider[],
): Map<string, { x: number; y: number }> {
  const lefts = rowLefts(laid);
  const placed = new Map<string, { x: number; y: number }>();
  for (const r of riders) {
    const row = laid.rowOf.get(r.frame);
    const top = row === undefined ? undefined : tops.get(row);
    if (row === undefined || top === undefined) continue;
    placed.set(r.id, riderAt(r, { x: laid.xOf.get(r.frame) ?? 0, top, left: lefts.get(row) ?? 0 }));
  }
  return placed;
}

/** Screens laid out, and the headings that ride with them. */
export interface Arranged {
  frames: FrameModel[];
  headings: Map<string, { x: number; y: number }>;
}

/**
 * Frames in a grid, keeping the board's top left corner where it was. A row that would cover something in
 * `obstacles` goes below it, and the rows after it below that: a grid goes around what it mustn't move. `origin` is
 * the corner it starts from when it isn't the frames' own, which a layout made again keeps to the place it was first
 * laid at, so a grid that was pushed down by something that has since gone comes back up.
 */
export function arrangeScreens(
  frames: FrameModel[],
  sizes: Record<string, Size>,
  request: ArrangeRequest,
  obstacles: Box[] = [],
  origin?: Point,
): FrameModel[] {
  return arrangeWith(frames, sizes, request, { obstacles, origin }).frames;
}

interface ArrangeOptions {
  obstacles?: Box[];
  origin?: Point;
  /** Headings that name some of the screens, which keep their place by them and get room in the grid. */
  riders?: Rider[];
}

/** `arrangeScreens`, with the headings in `riders` carried along: where each goes is in `headings`. */
export function arrangeWith(
  frames: FrameModel[],
  sizes: Record<string, Size>,
  request: ArrangeRequest,
  { obstacles = [], origin, riders = [] }: ArrangeOptions,
): Arranged {
  if (!frames.length) return { frames, headings: new Map() };
  const cells = cellsOf(frames, request);
  const along = offsetsAlong(cells, sizes);
  const { x: left, y: top } = origin ?? cornerOf(frames);
  const laid: Laid = {
    rowOf: new Map(cells.map((c) => [c.frame.id, c.row])),
    xOf: new Map(cells.map((c) => [c.frame.id, left + (along.get(c.frame.id) ?? 0)])),
  };
  const rows = new Map<number, Box[]>();
  for (const { frame, row } of cells) {
    const size = sizeOf(frame, sizes);
    const box = {
      x: laid.xOf.get(frame.id) ?? left,
      y: -LABEL_SPACE,
      width: size.width,
      height: size.height + LABEL_SPACE,
    };
    rows.set(row, [...(rows.get(row) ?? []), box]);
  }
  const ys = rowTops(withRiderBoxes(rows, laid, riders), top, obstacles);
  const placed = new Map(
    cells.map(({ frame, row }) => [frame.id, { x: laid.xOf.get(frame.id) ?? left, y: ys.get(row) ?? top }]),
  );
  return { frames: frames.map((f) => ({ ...f, ...placed.get(f.id) })), headings: ridersPlaced(laid, ys, riders) };
}

/**
 * New screens as a block of their own: to the right of what's there, a row to a page. What's on the board stays where
 * someone put it.
 */
export function newScreensAt(
  board: Board,
  sizes: Record<string, Size>,
  screens: NewScreen[],
  heights: Heights = {},
): { frames: FrameModel[]; origin: Point } {
  let grown = board;
  const made = screens.map((screen) => {
    const frame = screenOnPage(grown, sizes, screen);
    grown = withFrame(grown, frame);
    return frame;
  });
  const origin = cornerOf(made);
  const obstacles = obstaclesFor(board, sizes, heights, new Set());
  return { frames: arrangeScreens(made, sizes, { by: 'page' }, obstacles, origin), origin };
}

export const newScreens = (board: Board, sizes: Record<string, Size>, screens: NewScreen[], heights: Heights = {}) =>
  newScreensAt(board, sizes, screens, heights).frames;

/** The ordinary screens a removal means. A variant holds edits of its own, so it stays. */
export function screensToRemove(frames: FrameModel[], page: string, device?: string, id?: string): FrameModel[] {
  if (id) return frames.filter((f) => !f.variant && f.id === id);
  return frames.filter((f) => !f.variant && samePage(f.path, page) && (!device || f.device === device));
}
