// Making a component out of elements that are alike (SPEC.md, "Make a component"): what the inspector reads of each,
// what differs between them, and the limits both are held to. A page answers with these, so what it says is checked
// here before the board takes any of it. Pure.

import { MAX_SELECTOR } from './elementRef.ts';
import { isObject } from './guards.ts';
import { type Rect, STYLE_PROPS, type StyleProp } from './protocol.ts';
import { isSourcePlace } from './sourcePlace.ts';

/** How many alike are read, how much of each, and how long a value may be. */
export const MAX_READ_MATCHES = 50;
export const MAX_READ_PARTS = 40;
export const MAX_READ_VALUE = 200;
const MAX_PAGE = 2000;
export const MAX_CLASSES = 4000;
const MAX_STYLE = 2000;
const MAX_HINT = 80;

const KINDS = ['text', 'image', 'link', 'colour'] as const;

export interface MatchPart {
  /** The child positions that lead to it from the match itself, which is ''. */
  path: string;
  kind: (typeof KINDS)[number];
  value: string;
  /** What it might be called: a class of its element that says, else its tag. Of a colour, `color` or `background`. */
  hint: string;
}

export interface MatchRead {
  selector: string;
  /** Its selector finds another element first, so it says less than `at` does. */
  ambiguous?: true;
  /** Where it is by child positions from the root, with its tag, for once its classes have changed; '' in a shadow root. */
  at: string;
  page: string;
  source?: string;
  /** With `source`: its classes, and where the nearest element around it that says is written. */
  classes?: string;
  around?: string;
  /** Its box in the page, whatever is scrolled. */
  rect: Rect;
  styles: Record<StyleProp, string>;
  parts: MatchPart[];
  /** There is more in it than was read. */
  more?: true;
  /** In a dialog, menu or fixed box, which a page loaded again may not have open. */
  inLayer?: true;
}

/** What finds a match again. */
export type MatchRef = Pick<MatchRead, 'selector' | 'ambiguous' | 'at'>;

export interface Varies {
  path: string;
  kind: MatchPart['kind'];
  name: string;
  /** Each value it has among the matches, once. */
  values: string[];
  /** It becomes a prop. */
  on: boolean;
  /** Some of the matches have nothing there. */
  missing?: true;
}

const short = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const finite = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const flag = (v: unknown): boolean => v === undefined || v === true;

const PATH = /^(\d{1,5}(\.\d{1,5}){0,63})?$/;
const AT = /^(\d{1,5}(\/\d{1,5}){0,255} [a-z][\w.-]{0,79})?$/;

const isPart = (v: unknown): v is MatchPart =>
  isObject(v) &&
  short(v.path, 400) &&
  PATH.test(v.path) &&
  KINDS.includes(v.kind as MatchPart['kind']) &&
  short(v.value, MAX_READ_VALUE) &&
  short(v.hint, MAX_HINT);

const isRect = (v: unknown): boolean =>
  isObject(v) && finite(v.x) && finite(v.y) && finite(v.width) && finite(v.height);

/** Whether a page's answer is one the inspector would give of a match. */
export const isMatchRead = (v: unknown): v is MatchRead =>
  isObject(v) &&
  short(v.selector, MAX_SELECTOR) &&
  short(v.at, 2000) &&
  AT.test(v.at) &&
  short(v.page, MAX_PAGE) &&
  (v.source === undefined || isSourcePlace(v.source)) &&
  (v.classes === undefined || short(v.classes, MAX_CLASSES)) &&
  (v.around === undefined || isSourcePlace(v.around)) &&
  isRect(v.rect) &&
  isObject(v.styles) &&
  STYLE_PROPS.every((prop) => short((v.styles as Record<string, unknown>)[prop], MAX_STYLE)) &&
  Array.isArray(v.parts) &&
  v.parts.length <= MAX_READ_PARTS &&
  v.parts.every(isPart) &&
  flag(v.ambiguous) &&
  flag(v.more) &&
  flag(v.inLayer);

/** What a page answers `read-matches` with: null in the place of one it no longer finds. */
export const isMatchList = (v: unknown): boolean =>
  Array.isArray(v) && v.length <= MAX_READ_MATCHES && v.every((m) => m === null || isMatchRead(m));

/** One place to put the component in, as its page says it. */
export interface Replaced {
  page: string;
  selector: string;
  source?: string;
}

/** A component to make out of what was chosen: what it takes, and where it goes. */
export interface MakeRequest {
  name: string;
  varies: Varies[];
  replace: Replaced[];
}

/** What a component may be called. */
export const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]{0,59}$/;
