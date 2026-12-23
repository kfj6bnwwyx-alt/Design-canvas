// Far out, a heading's floor on screen (headings.ts) makes it larger on the board than its own size, so two headings
// with room between them at their own sizes can run into each other. Where they would, one gives way: the smaller size,
// or of two the same size the later on the board. It is hidden from the zoom where they meet and further out. What
// gives way is worked out when the headings change, never during a zoom; the rules for each zoom (zoomStyle.ts) hide
// it by its rank, so a board's ids never go into rule text. A heading that is selected or being written is never hidden.

import type { Heading } from './board.ts';
import { boxesOverlap } from './freeSpace.ts';
import { lineEm } from './headingMeasure.ts';
import type { Stands } from './headingStand.ts';
import {
  cappedFont,
  drawnHeight,
  dropAt,
  HEADING_SIZES,
  HEADING_SPEC,
  liftAt,
  type Room,
  restHeight,
  SUB_FLOOR,
  SUB_RATIO,
} from './headings.ts';
import type { Box } from './viewport.ts';
import { MIN_ZOOM } from './viewport.ts';

/** A heading where it was put, and how it stands among what is around it (headingStand.ts). */
type Placed = Pick<Heading, 'x' | 'y' | 'text' | 'sub' | 'size' | 'align'> & Room & { gap?: number };

/** The box a heading is drawn in at zoom `z`, in world px, its text measured. */
export function drawnBox(h: Placed, z: number): Box {
  const font = cappedFont(h, z, h);
  const sub = h.sub ? Math.max(font * SUB_RATIO, SUB_FLOOR / z) : 0;
  const width = Math.max(lineEm(h.text) * font, h.sub ? lineEm(h.sub, 'sub') * sub : 0);
  const height = drawnHeight(font, !!h.sub, z);
  // Drawn upward from the bottom edge it has at its own size, raised clear of a screen's name, and down again where
  // there is something above and room below.
  const y = h.y + restHeight(h) - liftAt(h.gap, z) - height + dropAt(height, z, h);
  return { x: h.align === 'right' ? h.x - width : h.x, y, width, height };
}

const meet = (a: Placed, b: Placed, z: number) => boxesOverlap(drawnBox(a, z), drawnBox(b, z));

/**
 * The zoom below which `met` is true, or 0 when it never is, or already at 100% (someone put it so). It grows truer as
 * the zoom falls, so it is one zoom, found by halving in steps of the zoom's logarithm.
 */
function zoomWhere(met: (z: number) => boolean): number {
  if (met(1) || !met(MIN_ZOOM)) return 0;
  let lo = Math.log(MIN_ZOOM);
  let hi = 0;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (met(Math.exp(mid))) lo = mid;
    else hi = mid;
  }
  return Math.exp(lo);
}

/** The zoom below which two headings run into each other: boxes only grow, on screen, as the zoom falls. */
export const meetZoom = (a: Placed, b: Placed): number => zoomWhere((z) => meet(a, b, z));

/**
 * Whether a heading, as small as it gets at zoom `z`, still covers what is above it. Within `reach` it isn't beside the
 * thing, whatever its height.
 */
function coversAbove(h: Placed, z: number): boolean {
  if (h.room === undefined) return false;
  const font = cappedFont(h, z, h);
  if (font <= (h.reach ?? 0) && font > HEADING_SPEC[h.size].font) return false;
  return drawnHeight(font, !!h.sub, z) + liftAt(h.gap, z) > h.room + (h.under ?? 0) + 0.5;
}

const sizeRank = (h: Placed) => HEADING_SIZES.indexOf(h.size);

/** Whether `a` gives way to `b`: a smaller size, or the same size later on the board. */
const givesWayTo = (a: Placed, ai: number, b: Placed, bi: number) =>
  sizeRank(a) < sizeRank(b) || (sizeRank(a) === sizeRank(b) && ai > bi);

/** Headings that give way, each with the zoom it is hidden below, the first hidden first (`rank` is the index). */
export interface Yields {
  rank: Map<string, number>;
  zooms: number[];
}

export const NO_YIELDS: Yields = { rank: new Map(), zooms: [] };

/** Which headings give way, and from what zoom. */
export function headingYields(put: Heading[] = [], stands: Stands = {}): Yields {
  const headings = put.map((h) => ({ ...h, ...stands[h.id] }));
  const found = headings.flatMap((h, i) => {
    let zoom = zoomWhere((z) => coversAbove(h, z));
    headings.forEach((o, j) => {
      if (j !== i && givesWayTo(h, i, o, j)) zoom = Math.max(zoom, meetZoom(h, o));
    });
    return zoom > 0 ? [{ id: h.id, zoom }] : [];
  });
  found.sort((a, b) => b.zoom - a.zoom);
  return { rank: new Map(found.map((f, i) => [f.id, i])), zooms: found.map((f) => f.zoom) };
}

/** The rule hiding, at zoom `z`, the headings that give way there: never one selected or being written. */
export function yieldRules(zooms: readonly number[], z: number): string {
  const hidden = zooms.filter((at) => z < at).length;
  if (!hidden) return '';
  const selectors = Array.from(
    { length: hidden },
    (_, i) => `.heading[data-yield="${i}"]:not(.is-selected):not(:has(.heading-input))`,
  );
  return `${selectors.join(',\n')} { visibility: hidden; }\n`;
}
