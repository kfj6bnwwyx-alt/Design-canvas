// Tidy up: screens in their left-to-right order, in rows that wrap before they get very wide. A size set (sizeSets.ts)
// is a unit that stays together in one row. A component's stories are one too, in a row of their own below the pages,
// whatever their sizes: a size set is one page, so it stays whole there.

import { componentKey } from '../shared/stories.ts';
import { FRAME_GAP, type FrameModel, sizeOf } from './board.ts';
import { type Arranged, type Laid, ridersPlaced, rowTops, withRiderBoxes } from './boardArrange.ts';
import type { Size } from './camera.ts';
import type { Rider } from './headingRiders.ts';
import { type Box, LABEL_SPACE } from './viewport.ts';

/** How wide a row of tidied screens may get before the next screen starts a new one. */
const TIDY_ROW_WIDTH = 6000;

type Unit = FrameModel[];
type Sizes = Record<string, Size>;

const byPlace = (a: FrameModel, b: FrameModel) => a.x - b.x || a.y - b.y;

/** What keeps a screen with others: the component it is a story of, else its size set. */
function unitKey(f: FrameModel): string | null {
  const component = componentKey(f.path);
  if (component !== null) return `story:${component}`;
  return f.sizeSet ? `set:${f.sizeSet}` : null;
}

/** The screens as units in board order: each component and size set as one, in its own order, the rest alone. */
function unitsOf(frames: FrameModel[]): Unit[] {
  const kept = new Map<string, Unit>();
  const units: Unit[] = [];
  for (const f of [...frames].sort(byPlace)) {
    const key = unitKey(f);
    const unit = key === null ? undefined : kept.get(key);
    if (unit) {
      unit.push(f);
    } else {
      const made = [f];
      units.push(made);
      if (key !== null) kept.set(key, made);
    }
  }
  return units;
}

const widthOf = (unit: Unit, sizes: Sizes) =>
  unit.reduce((sum, f) => sum + sizeOf(f, sizes).width, 0) + FRAME_GAP * (unit.length - 1);

/** Units in rows: a unit starts a new row when it would take its row past `max`; one wider than that has a row to itself. */
function rowsOf(units: Unit[], sizes: Sizes, max: number): Unit[][] {
  const rows: Unit[][] = [];
  let used = 0;
  for (const unit of units) {
    const width = widthOf(unit, sizes);
    if (!rows.length || used + FRAME_GAP + width > max) {
      rows.push([unit]);
      used = width;
    } else {
      rows[rows.length - 1].push(unit);
      used += FRAME_GAP + width;
    }
  }
  return rows;
}

const isStories = (unit: Unit) => componentKey(unit[0].path) !== null;

const topOf = (unit: Unit) => Math.min(...unit.map((f) => f.y));

/**
 * The pages' rows, packed as if there were no stories, then a row for each component, top to bottom as they stand.
 * Kept apart so that tidying again changes nothing: every row starts at one x, so ordering them all by x would mix
 * components in among the pages.
 */
function gridRows(units: Unit[], sizes: Sizes, max: number): Unit[][] {
  const pages = units.filter((u) => !isStories(u));
  const components = units.filter(isStories).sort((a, b) => topOf(a) - topOf(b) || a[0].x - b[0].x);
  return [...rowsOf(pages, sizes, max), ...components.map((u) => [u])];
}

/** The corner the grid is laid from: the pages' own, so that stories don't move them; with none, the stories'. */
function anchorOf(rows: Unit[][]) {
  const all = rows.flat(2);
  const pages = all.filter((f) => componentKey(f.path) === null);
  const own = pages.length ? pages : all;
  return { left: Math.min(...own.map((f) => f.x)), top: Math.min(...own.map((f) => f.y)) };
}

/** Each frame's x along its row, and each row's boxes (relative to the row's top) for finding where the rows go. */
function alongRows(rows: Unit[][], left: number, sizes: Sizes) {
  const xs = new Map<string, number>();
  const boxes = new Map<number, Box[]>();
  rows.forEach((row, i) => {
    let x = left;
    const row_boxes: Box[] = [];
    for (const f of row.flat()) {
      const size = sizeOf(f, sizes);
      xs.set(f.id, x);
      row_boxes.push({ x, y: -LABEL_SPACE, width: size.width, height: size.height + LABEL_SPACE });
      x += size.width + FRAME_GAP;
    }
    boxes.set(i, row_boxes);
  });
  return { xs, boxes };
}

/**
 * Frames lined up left to right in their current order, top-aligned and evenly spaced, in a grid of rows when one row
 * would pass `max` wide. The top left corner stays where it was (the pages', where there are stories too).
 */
export function tidyUp(frames: FrameModel[], sizes: Sizes = {}, max = TIDY_ROW_WIDTH): FrameModel[] {
  return tidyWith(frames, sizes, {}, max).frames;
}

interface TidyOptions {
  /** Headings that name some of the screens: they keep their place by them, and their rows make room for them. */
  riders?: Rider[];
  /** What the rows go around: the headings that stay. */
  obstacles?: Box[];
}

/** `tidyUp`, with the headings in `riders` carried along: where each goes is in `headings`. */
export function tidyWith(
  frames: FrameModel[],
  sizes: Sizes,
  { riders = [], obstacles = [] }: TidyOptions,
  max = TIDY_ROW_WIDTH,
): Arranged {
  if (!frames.length) return { frames, headings: new Map() };
  const rows = gridRows(unitsOf(frames), sizes, max);
  const { left, top } = anchorOf(rows);
  const { xs, boxes } = alongRows(rows, left, sizes);
  const laid: Laid = { rowOf: new Map(rows.flatMap((row, i) => row.flat().map((f) => [f.id, i] as const))), xOf: xs };
  const ys = rowTops(withRiderBoxes(boxes, laid, riders), top, obstacles);
  const placed = new Map<string, { x: number; y: number }>();
  rows.forEach((row, i) => {
    for (const f of row.flat()) placed.set(f.id, { x: xs.get(f.id) ?? f.x, y: ys.get(i) ?? f.y });
  });
  return { frames: frames.map((f) => ({ ...f, ...placed.get(f.id) })), headings: ridersPlaced(laid, ys, riders) };
}
