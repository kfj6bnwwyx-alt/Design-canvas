// How a piece of a page looks, inside and out, so that two can be compared (src/shell/compareLooks.ts): the box and the
// styles of it and of each element in it, its words as they read, and what its pictures and links are. It says nothing
// of where it was read, so the two may be on different pages. A page answers with these, so what it says is checked
// here. Pure.

import { isObject } from './guards.ts';
import { STYLE_PROPS } from './protocol.ts';

/**
 * What is compared of each element: what the panel knows, and what else shows that no box, word or picture would tell
 * of. It is a list: a style that isn't in it can change unseen (docs/gaps.md).
 */
export const LOOK_PROPS = [
  ...STYLE_PROPS,
  'appearance',
  'accent-color',
  'backdrop-filter',
  'background-blend-mode',
  'background-clip',
  'background-image',
  'background-position',
  'background-repeat',
  'background-size',
  'border-image-source',
  'clip-path',
  'fill',
  'filter',
  'font-family',
  'font-style',
  'font-variant',
  'letter-spacing',
  'list-style-image',
  'list-style-type',
  'mask-image',
  'mask-position',
  'mask-repeat',
  'mask-size',
  'mix-blend-mode',
  'object-fit',
  'object-position',
  'outline-color',
  'outline-style',
  'outline-width',
  'rotate',
  'scale',
  'stroke',
  'stroke-dasharray',
  'stroke-width',
  'text-decoration-color',
  'text-decoration-line',
  'text-decoration-style',
  'text-indent',
  'text-overflow',
  'text-shadow',
  'text-transform',
  'transform',
  'white-space',
  'word-spacing',
  'z-index',
  '-webkit-line-clamp',
  '-webkit-text-fill-color',
  '-webkit-text-stroke-width',
  // What a stylesheet draws before and after its words.
  '::before',
  '::after',
] as const;

/** How many elements of one are read, itself included, and how long a value may be once it's shortened (`whole`). */
export const MAX_LOOK_ELEMENTS = 300;
const MAX_START = 180;
export const MAX_LOOK_VALUE = 220;
/** The same of a style, whose colours are only told to be the same by reading them. */
export const MAX_LOOK_STYLE = 640;
/** What a mark of how long the rest was takes. */
const MARK = MAX_LOOK_VALUE - MAX_START;

/** How many fonts that didn't load are named, and how long a name may be. */
export const MAX_MISSING_FONTS = 12;
export const MAX_FONT_NAME = 80;
export const isFontList = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= MAX_MISSING_FONTS &&
  v.every((name) => typeof name === 'string' && name.length <= MAX_FONT_NAME);

/** Why one couldn't be read whole: private, too much in it, something no page can read, or an edit's preview on it. */
export const UNREAD = ['private', 'long', 'closed', 'preview'] as const;
export type Unread = (typeof UNREAD)[number];

export interface LookElement {
  tag: string;
  /** How deep in it: 0 for the piece itself. In document order, these give its whole build. */
  depth: number;
  /** x, y, width and height, from the top left corner of the piece. */
  box: [number, number, number, number];
  /** Which of `styles` it has. */
  style: number;
}

export interface PlaceLook {
  elements: LookElement[];
  /** Each different set of values the elements have, by `LOOK_PROPS`. */
  styles: string[][];
  /** Its words in the order they are read, its spaces as one, with a space where blocks break. */
  words: string;
  /** The addresses of its pictures, and the outlines of its drawings. */
  pictures: string[];
  /** The `srcset`s its pictures have, each several addresses; missing where none has one. */
  sets?: string[];
  links: string[];
  /** The fonts it uses that didn't load, as `Inter 700`: other letters stand in for them. */
  fonts?: string[];
  /** Not all of it was read, so that nothing is known to be the same. */
  unread?: Unread;
}

/** A number that differs, for all that matters here, where the text does. */
function digest(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** A value short enough to send that is still another where any of it is: its start, its length and its digest. */
export const whole = (s: string, max = MAX_LOOK_VALUE): string =>
  s.length <= max - MARK ? s : `${s.slice(0, max - MARK)}… (${s.length}, ${digest(s)})`;

/** Whether it is only the start of one. */
export const isShortened = (s: string): boolean => /… \(\d+, \w+\)$/.test(s);

/** As much of one as is there to be read, without what stands for the rest. */
export const startOf = (s: string): string => (s.length <= MAX_START ? s : `${s.slice(0, MAX_START)}…`);

const short = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_LOOK_VALUE;
const listOf = (v: unknown, most: number, is: (one: unknown) => boolean): boolean =>
  Array.isArray(v) && v.length <= most && v.every(is);
const index = (v: unknown, below: number): boolean =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;

const isElement = (v: unknown, styles: number): boolean =>
  isObject(v) &&
  short(v.tag) &&
  index(v.depth, MAX_LOOK_ELEMENTS) &&
  index(v.style, styles) &&
  Array.isArray(v.box) &&
  v.box.length === 4 &&
  v.box.every((n) => Number.isFinite(n));

const isValue = (v: unknown): boolean => typeof v === 'string' && v.length <= MAX_LOOK_STYLE;
const isStyle = (v: unknown): boolean =>
  listOf(v, LOOK_PROPS.length, isValue) && (v as unknown[]).length === LOOK_PROPS.length;

/** Whether a page's answer is one the inspector would give. */
export function isPlaceLook(v: unknown): v is PlaceLook {
  if (!isObject(v) || !listOf(v.styles, MAX_LOOK_ELEMENTS, isStyle)) return false;
  const styles = (v.styles as unknown[]).length;
  return (
    listOf(v.elements, MAX_LOOK_ELEMENTS, (el) => isElement(el, styles)) &&
    (v.elements as unknown[]).length > 0 &&
    short(v.words) &&
    listOf(v.pictures, MAX_LOOK_ELEMENTS, short) &&
    listOf(v.links, MAX_LOOK_ELEMENTS, short) &&
    (v.sets === undefined || listOf(v.sets, MAX_LOOK_ELEMENTS, short)) &&
    (v.fonts === undefined || isFontList(v.fonts)) &&
    (v.unread === undefined || UNREAD.includes(v.unread as Unread))
  );
}
