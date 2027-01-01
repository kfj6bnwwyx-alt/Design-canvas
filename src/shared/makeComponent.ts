// Making a component out of elements that are alike (SPEC.md, "Make a component"): what the inspector reads of each,
// what differs between them, and the limits both are held to. A page answers with these, so what it says is checked
// here before the board takes any of it. Pure.

import { MAX_SELECTOR } from './elementRef.ts';
import { isObject } from './guards.ts';
import { isPath } from './paths.ts';
import { isPlaceLook, type PlaceLook } from './placeLook.ts';
import { isPropName } from './propName.ts';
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
export const MAX_TAGS = 400;

const KINDS = ['text', 'image', 'link', 'colour'] as const;

export interface MatchPart {
  /** The child positions that lead to it from the match itself, which is ''. */
  path: string;
  kind: (typeof KINDS)[number];
  value: string;
  /** What it might be called: a class of its element that says, else its tag. Of a colour, `color` or `background`. */
  hint: string;
  /** Of a colour, what its element might be called. */
  of?: string;
  /** How many elements there are at each step of `path`, its own among them; missing for the match itself. */
  among?: string;
  /** No class says what its element is: it goes by its tag alone. */
  tagOnly?: true;
  /** The tags that lead to it, where each is the only one of its tag beside its siblings: `div/h3`. */
  tags?: string;
}

export interface MatchRead {
  selector: string;
  /** Its selector finds another element first, so it says less than `at` does. */
  ambiguous?: true;
  /** Where it is by child positions from the root, with its tag, for once its classes have changed; '' in a shadow root. */
  at: string;
  page: string;
  source?: string;
  classes?: string;
  /** With `source`: where the nearest element around it that says is written. */
  around?: string;
  /** Its box in the page, whatever is scrolled. */
  rect: Rect;
  styles: Record<StyleProp, string>;
  parts: MatchPart[];
  /** There is more in it than was read. */
  more?: true;
  /** Something in it is private, or a field, which isn't read. */
  hidden?: true;
  /** Of one asked about again: its page has not arrived yet, or says that it is still being drawn. */
  drawing?: true;
  /** Of one asked about again: what finds it finds others too. */
  twice?: true;
  /** How it looks inside and out, of one that was asked about by what finds it. */
  look?: PlaceLook;
}

/** What finds a match again. */
export type MatchRef = Pick<MatchRead, 'selector' | 'ambiguous' | 'at'>;

export interface Varies {
  path: string;
  kind: MatchPart['kind'];
  name: string;
  /** The person called it that, not the page. */
  chosen?: true;
  /** Each value it has among the matches, once. */
  values: string[];
  /** It becomes a prop. */
  on: boolean;
  /** Some of the matches have nothing there. */
  missing?: true;
  /** Some have more parts there than others and only tags to tell them by, so which is which isn't known. */
  unpaired?: true;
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
  short(v.hint, MAX_HINT) &&
  (v.of === undefined || short(v.of, MAX_HINT)) &&
  (v.among === undefined || (short(v.among, 400) && PATH.test(v.among))) &&
  flag(v.tagOnly) &&
  (v.tags === undefined || short(v.tags, MAX_TAGS));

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
  flag(v.hidden) &&
  flag(v.drawing) &&
  flag(v.twice) &&
  (v.look === undefined || isPlaceLook(v.look));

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
  /** What the tab that asked knows its run by (`Turn.making`). */
  key: string;
  name: string;
  varies: Varies[];
  replace: Replaced[];
  /** What differs in how they look, for Claude alone to keep: a line for each style or their classes. */
  looks?: string[];
  /** The name may be taken: not all the project's could be read. Only the server sets it: a POST can't. */
  unsure?: true;
  /** Where the project keeps its components. Only the server sets it: a POST can't. */
  folder?: string;
}

/** What a component may be called. */
export const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]{0,59}$/;

/** A name of the language, the browser's or React's own, which a component called that would hide where it's used. */
const RESERVED = new Set(
  `Array ArrayBuffer Audio BigInt Blob Boolean Buffer CSS Date Document Element Error Event EventTarget File FormData
  Function Headers Image Infinity Intl Iterator JSON Map Math NaN Node NodeList Notification Number Object Option
  Promise Proxy Range Reflect RegExp Request Response Selection Set String Symbol Text URL WeakMap WeakRef WeakSet
  Window Worker Activity Children Component Fragment Profiler PureComponent React ReactDOM StrictMode Suspense
  KeepAlive Teleport Transition TransitionGroup`.split(/\s+/),
);
export const isReserved = (name: string): boolean => RESERVED.has(name);

/** One the project has already may be called anything code can: nothing else goes in a request for one. */
const EXISTING = /^[A-Za-z_$][\w$]{0,99}$/;
export const isComponentName = (v: unknown): v is string => typeof v === 'string' && EXISTING.test(v);

/** The name there is already, whatever its case: a Mac would write the one file over the other. */
export const nameTaken = (name: string, components: readonly string[]): string | null =>
  components.find((c) => c.toLowerCase() === name.toLowerCase()) ?? null;

/** How much of what varies a request says, and how many values of each: Claude has the places to read. */
export const MAX_VARIES = 100;
export const MAX_EXAMPLES = 5;
export const MAX_LOOKS = 40;
export const MAX_LOOK_LINE = 600;

const KEY = /^[\w-]{1,40}$/;

const isList = (v: unknown, most: number): v is unknown[] => Array.isArray(v) && v.length <= most;

function parseVaries(v: unknown): Varies | null {
  if (!isObject(v) || !short(v.path, 400) || !PATH.test(v.path)) return null;
  const { path, name, values } = v;
  const kind = KINDS.find((k) => k === v.kind);
  if (!kind || !isPropName(name) || !isList(values, MAX_EXAMPLES)) return null;
  if (!values.every((value) => short(value, MAX_READ_VALUE))) return null;
  return {
    path,
    kind,
    name,
    values,
    on: v.on === true,
    ...(v.chosen === true && { chosen: true }),
    ...(v.missing === true && { missing: true }),
    ...(v.unpaired === true && { unpaired: true }),
  };
}

function parseReplaced(v: unknown): Replaced | null {
  if (!isObject(v) || !isPath(v.page) || !short(v.page, MAX_PAGE)) return null;
  if (!short(v.selector, MAX_SELECTOR) || !v.selector) return null;
  if (v.source !== undefined && !isSourcePlace(v.source)) return null;
  return { page: v.page, selector: v.selector, ...(v.source && { source: v.source }) };
}

/** All of them, or null when any one isn't right. */
function parseAll<T>(v: unknown, most: number, parse: (one: unknown) => T | null): T[] | null {
  if (!isList(v, most)) return null;
  const all = v.map(parse).filter((one) => one !== null);
  return all.length === v.length ? all : null;
}

/** Whether two props would have one name. */
function isTwice(varies: readonly Varies[]): boolean {
  const names = varies.filter((v) => v.on).map((v) => v.name);
  return new Set(names).size < names.length;
}

/** What to make, from untrusted JSON, or null when it isn't whole. */
export function parseMake(v: unknown): MakeRequest | null {
  if (!isObject(v)) return null;
  const { key, name } = v;
  if (typeof key !== 'string' || !KEY.test(key) || typeof name !== 'string' || !COMPONENT_NAME.test(name)) return null;
  if (isReserved(name)) return null;
  const looks = v.looks === undefined ? [] : parseAll(v.looks, MAX_LOOKS, (l) => (short(l, MAX_LOOK_LINE) ? l : null));
  const varies = parseAll(v.varies, MAX_VARIES, parseVaries);
  const replace = parseAll(v.replace, MAX_READ_MATCHES, parseReplaced);
  if (!varies || isTwice(varies) || !looks || !replace?.length) return null;
  return { key, name, varies, replace, ...(looks.length > 0 && { looks }) };
}

/** A component there is already, to use for the selected element, by the key its tab knows the run by. */
export interface UseRequest {
  key: string;
  name: string;
}

export const parseUse = (v: unknown): UseRequest | null =>
  isObject(v) && typeof v.key === 'string' && KEY.test(v.key) && isComponentName(v.name)
    ? { key: v.key, name: v.name }
    : null;
