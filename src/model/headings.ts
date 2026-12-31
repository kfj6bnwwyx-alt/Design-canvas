// A heading: a large label for a region of the board, such as the name of a row of screens. It lives in world px like
// everything else, but its type keeps a floor on its size on screen, so it stays readable when the whole board is in
// view. The rule for that floor is written per zoom (zoomStyle.ts, `headingRules`); this module holds the sizes, the
// limits and what is read back from a saved board.

import { lineEm } from './headingMeasure.ts';
import type { Box } from './viewport.ts';

export const HEADING_SIZES = ['s', 'm', 'l'] as const;
export type HeadingSize = (typeof HEADING_SIZES)[number];
export const DEFAULT_HEADING_SIZE: HeadingSize = 'm';

export const HEADING_SIZE_NAMES: Record<HeadingSize, string> = { s: 'Small', m: 'Medium', l: 'Large' };

/**
 * A size's type in world px, and the least it is drawn at on screen: it is as set on the board while that's bigger than
 * the floor, and the floor from the zoom where it isn't (about 20% for a medium one).
 */
export const HEADING_SPEC: Record<HeadingSize, { font: number; floor: number }> = {
  s: { font: 40, floor: 14 },
  m: { font: 72, floor: 20 },
  l: { font: 128, floor: 28 },
};

/** The second line's type is this much of the heading's, never under `SUB_FLOOR` px on screen (the panel's small type). */
export const SUB_RATIO = 0.42;
export const SUB_FLOOR = 11;

export const MAX_HEADING_TEXT = 80;
export const MAX_HEADING_SUB = 120;

/** Which side of its point a heading's text sits on: `right` ends at the point, so it grows away from a row beside it. */
export const HEADING_ALIGNS = ['left', 'right'] as const;
export type HeadingAlign = (typeof HEADING_ALIGNS)[number];

export const isHeadingSize = (v: unknown): v is HeadingSize => HEADING_SIZES.includes(v as HeadingSize);

/** The heading's type size in world px at zoom `z`: its own, or the floor if that is more. */
export const headingFont = (size: HeadingSize, z: number): number => {
  const { font, floor } = HEADING_SPEC[size];
  return Math.max(font, floor / z);
};

/** The second line's type size in world px at zoom `z`. */
export const subFont = (size: HeadingSize, z: number): number =>
  Math.max(headingFont(size, z) * SUB_RATIO, SUB_FLOOR / z);

/** Headings.css: the line height, and the space over the second line in its own size. */
export const DRAWN_LINE = 1.1;
export const SUB_GAP = 0.3;

/** How tall a heading is drawn at its own size, in world px. Its bottom edge stays there as its type grows. */
export const restHeight = ({ size, sub }: { size: HeadingSize; sub?: string }): number => {
  const { font } = HEADING_SPEC[size];
  return font * DRAWN_LINE + (sub ? font * SUB_RATIO * (DRAWN_LINE + SUB_GAP) : 0);
};

/** The room a screen's name takes above the screen, in screen px (`.device-label`, Stage.css). */
export const NAME_ROOM = 24;

/**
 * How far above that bottom edge a heading standing `gap` world px over a screen is raised at zoom `z`: what the
 * screen's name needs beyond the gap. Nothing at 100% or nearer, where a heading is where it was put.
 */
export const liftAt = (gap: number | undefined, z: number): number =>
  gap === undefined ? 0 : Math.max(0, NAME_ROOM / z - Math.max(gap, NAME_ROOM));

/**
 * What is around a heading that stands under something (headingStand.ts): the `room` over its bottom edge to the bottom
 * of that, how far it may go down instead (`under`, up to what is below it), and how large its type may be and still
 * not `reach` what is above sideways.
 */
export interface Room {
  room?: number;
  under?: number;
  reach?: number;
}

/** How far down a heading `height` tall goes at zoom `z` rather than cover what is above it: as far as it may. */
export const dropAt = (height: number, z: number, at: Room & { gap?: number }): number =>
  at.room === undefined ? 0 : Math.min(Math.max(0, height + liftAt(at.gap, z) - at.room), at.under ?? 0);

/** How tall a heading of type `font` is drawn at zoom `z`, its second line included. */
export const drawnHeight = (font: number, sub: boolean, z: number): number =>
  font * DRAWN_LINE + (sub ? Math.max(font * SUB_RATIO, SUB_FLOOR / z) * (DRAWN_LINE + SUB_GAP) : 0);

/** The largest type whose heading fits `avail` world px of height. Headings.css does the same sums. */
export const fitFont = (avail: number, sub: boolean, z: number): number =>
  sub
    ? Math.min(
        avail / (DRAWN_LINE + SUB_RATIO * (DRAWN_LINE + SUB_GAP)),
        (avail - (SUB_FLOOR / z) * (DRAWN_LINE + SUB_GAP)) / DRAWN_LINE,
      )
    : avail / DRAWN_LINE;

/**
 * The type a heading is drawn at: `headingFont`, but it stops growing where, with what is under it, it would cover what
 * is above it. It stays at least `SUB_FLOOR` px on screen even so, over what is above if need be, since a view of the
 * whole board is read by its headings; and never under its own size.
 */
export function cappedFont(h: { size: HeadingSize; sub?: string }, z: number, at: Room & { gap?: number }): number {
  const grown = headingFont(h.size, z);
  if (at.room === undefined) return grown;
  const fit = fitFont(at.room + (at.under ?? 0) - liftAt(at.gap, z), !!h.sub, z);
  return Math.max(HEADING_SPEC[h.size].font, Math.min(grown, Math.max(at.reach ?? 0, fit, SUB_FLOOR / z)));
}

/** One line of text from anything typed or read: line breaks and runs of space become one space, cut to `max`. */
export const oneLine = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** A line is this many of its sizes tall. */
const LINE = 1.15;

interface Placed {
  x: number;
  y: number;
  text: string;
  sub?: string;
  size: HeadingSize;
  align?: HeadingAlign;
}

/** The box a heading takes on the board at the size it has there (not the floor's), for finding room by it: its text measured. */
export function headingBox(h: Placed): Box {
  const { font } = HEADING_SPEC[h.size];
  const sub = font * SUB_RATIO;
  const width = Math.max(lineEm(h.text) * font, lineEm(h.sub ?? '', 'sub') * sub, font);
  const height = font * LINE + (h.sub ? sub * 1.35 : 0);
  return { x: h.align === 'right' ? h.x - width : h.x, y: h.y, width, height };
}

/**
 * Letters are wider than `LETTER` says for a fit, which must never take a heading for narrower than it is drawn: the
 * heaviest weight across a line of capitals and wide letters. A little room over is harmless.
 */
const WIDE_LETTER = 0.68;
const WIDE_SUB_LETTER = 0.6;

/**
 * The box a heading takes on the board at zoom `z`, where its type is at least its floor on screen and so may be far
 * larger in world px than at its own size (`headingBox`, which is for finding room and stays as it is). For fitting a
 * view, so it errs wide. A grown heading stands on the bottom edge it has at its own size, raised by `liftAt` where it
 * is `gap` over a screen.
 */
export function headingBoxAt(h: Placed, z: number, gap?: number): Box {
  const font = headingFont(h.size, z);
  const sub = subFont(h.size, z);
  const width = Math.max(h.text.length * font * WIDE_LETTER, (h.sub?.length ?? 0) * sub * WIDE_SUB_LETTER, font);
  const height = font * 1.2 + (h.sub ? sub * 1.5 : 0);
  const grown = font > HEADING_SPEC[h.size].font;
  const y = grown ? h.y + restHeight(h) - liftAt(gap, z) - height : h.y;
  return { x: h.align === 'right' ? h.x - width : h.x, y, width, height };
}
