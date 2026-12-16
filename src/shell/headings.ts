// A heading: a large label for a region of the board, such as the name of a row of screens. It lives in world px like
// everything else, but its type keeps a floor on its size on screen, so it stays readable when the whole board is in
// view. The rule for that floor is written per zoom (zoomStyle.ts, `headingRules`); this module holds the sizes, the
// limits and what is read back from a saved board.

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

/** One line of text from anything typed or read: line breaks and runs of space become one space, cut to `max`. */
export const oneLine = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Bold type is about this many of its sizes across a letter on average, and a line this many tall: a box is estimated. */
const LETTER = 0.58;
const LINE = 1.15;

interface Placed {
  x: number;
  y: number;
  text: string;
  sub?: string;
  size: HeadingSize;
  align?: HeadingAlign;
}

/** The box a heading takes on the board at the size it has there (not the floor's), for finding room by it. */
export function headingBox(h: Placed): Box {
  const { font } = HEADING_SPEC[h.size];
  const sub = font * SUB_RATIO;
  const width = Math.max(h.text.length * font * LETTER, (h.sub?.length ?? 0) * sub * 0.5, font);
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
 * view, so it errs wide.
 */
export function headingBoxAt(h: Placed, z: number): Box {
  const font = headingFont(h.size, z);
  const sub = subFont(h.size, z);
  const width = Math.max(h.text.length * font * WIDE_LETTER, (h.sub?.length ?? 0) * sub * WIDE_SUB_LETTER, font);
  const height = font * 1.2 + (h.sub ? sub * 1.5 : 0);
  return { x: h.align === 'right' ? h.x - width : h.x, y: h.y, width, height };
}
