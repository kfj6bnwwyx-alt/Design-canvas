// What was on a page when its picture was taken for a published board (SPEC.md phase 8, "Inspecting"): each element
// worth pointing at, as the inspector reports it, with its box in the picture's px from its top left. The capture
// writes it (src/inspector/capture.ts, server/publish/) and the viewer reads it, trusting nothing, through
// `parseElementMap`. Both ends go by the limits here.

import { isObject } from './guards.ts';
import {
  type ElementSnapshot,
  type NameProp,
  PAINT_PROPS,
  type Rect,
  STYLE_PROPS,
  type StyleProp,
} from './protocol.ts';
import { clip } from './text.ts';

export const ELEMENT_MAP_VERSION = 1;

/** The file beside a picture: `shots/<screen id>.json`. */
export interface ElementMap {
  version: typeof ELEMENT_MAP_VERSION;
  /** Each set of styles once: a page's elements mostly share a few, and they are most of an element's bytes. */
  styles: ElementSnapshot['styles'][];
  /** Each element with `styles` as its place in the table. */
  elements: (Omit<ElementSnapshot, 'styles'> & { styles: number })[];
  /** How many elements on the picture there was no room for. */
  omitted?: number;
}

/** So one page can't make a file the viewer chokes on: elements kept until either runs out. */
export const MAX_ELEMENTS = 5000;
/** Of the elements and their table of styles as the file has them. An element is some 300 to 600 bytes. */
export const MAX_ELEMENT_BYTES = 2_000_000;
/** `text` and `html` only name an element, so they're kept short. */
export const MAP_TEXT = 60;
export const MAP_HTML = 240;

const MAX_ID = 40;
const MAX_TAG = 60;
/** The longest selector a published map holds, and so the longest the inspector writes (selectorFor.ts). */
export const MAX_SELECTOR = 1000;
const MAX_CLASSES = 2000;
const MAX_PAGE = 2048;
const MAX_STYLE = 300;
const MAX_ANCESTORS = 200;
const MAX_LABEL = 500;
const MAX_SIDE = 100_000;
const MAX_SIMILAR = 1_000_000;

/** The box figure's sides, whose names come after the panel's rows': a busy element keeps its rows' names first. */
export const BOX_PROPS = [
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
] as const satisfies readonly StyleProp[];

/** The props whose design token or class the map names, the panel's own, in the order names are kept when there's no room for all. */
export const NAME_PROPS = [
  'font-size',
  'line-height',
  'font-weight',
  'text-align',
  'color',
  'background-color',
  'border-radius',
  'opacity',
  'display',
  'flex-direction',
  'align-items',
  'justify-content',
  'gap',
  ...BOX_PROPS,
  // Named after the rest, so a busy element gives these up first.
  'width',
  'height',
  ...PAINT_PROPS,
] as const satisfies readonly NameProp[];
/** Of one element: the tokens and classes that set its values, together, so a busy element can't make the map big. */
export const MAX_NAMES = 12;
export const MAX_NAME = 80;

export type Names = Partial<Record<NameProp, string>>;

const isToken = (v: unknown): v is string => text(v, MAX_NAME) && /^--[^\s]+$/.test(v);
const isClass = (v: unknown): v is string => text(v, MAX_NAME) && /^[^\s.]\S*$/.test(v);

/** The tokens and classes of an element from untrusted data: only the panel's props, short names, 12 in all. */
export function boundedNames(tokens: unknown, setBy: unknown): { tokens?: Names; setBy?: Names } {
  const kept: { tokens: Names; setBy: Names } = { tokens: {}, setBy: {} };
  let count = 0;
  for (const prop of NAME_PROPS) {
    const token = isObject(tokens) ? tokens[prop] : undefined;
    const cls = isObject(setBy) ? setBy[prop] : undefined;
    if (count < MAX_NAMES && isToken(token)) {
      kept.tokens[prop] = token;
      count++;
    }
    if (count < MAX_NAMES && isClass(cls)) {
      kept.setBy[prop] = cls;
      count++;
    }
  }
  return {
    ...(Object.keys(kept.tokens).length > 0 && { tokens: kept.tokens }),
    ...(Object.keys(kept.setBy).length > 0 && { setBy: kept.setBy }),
  };
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The styles as a map takes them: a shadow too long for it is left out, not the element. */
const fitting = (styles: ElementSnapshot['styles']) =>
  (styles['box-shadow']?.length ?? 0) > MAX_SHADOW_STYLE ? { ...styles, 'box-shadow': '' } : styles;

/** An element as the map keeps it: its naming text cut short, its box to a hundredth of a px, and no path of the source. */
export function forMap(el: ElementSnapshot, shift: { x: number; y: number } = { x: 0, y: 0 }): ElementSnapshot {
  const { source: _, sourceWithin: __, fromSource: ___, cornerTokens: ____, leftOut: _____, ...rest } = el;
  const { x, y, width, height } = el.rect;
  return {
    ...rest,
    text: clip(el.text, MAP_TEXT),
    html: clip(el.html, MAP_HTML),
    rect: { x: round(x + shift.x), y: round(y + shift.y), width: round(width), height: round(height) },
    overridden: [],
    styles: fitting(el.styles),
  };
}

// --- Writing it ---

/** A table of styles, filled as elements are put in: each element as the file has it, and what it added to the file. */
function packer() {
  const places = new Map<string, number>();
  const styles: ElementSnapshot['styles'][] = [];
  return {
    styles,
    add(el: ElementSnapshot) {
      const key = JSON.stringify(el.styles);
      let at = places.get(key);
      let bytes = 0;
      if (at === undefined) {
        at = styles.push(el.styles) - 1;
        places.set(key, at);
        bytes = key.length + 1;
      }
      const element = { ...el, styles: at };
      return { element, bytes: bytes + JSON.stringify(element).length + 1 };
    },
  };
}

/** How many bytes each element adds to the file, asked in the order they go in. */
export function byteCounter(): (el: ElementSnapshot) => number {
  const pack = packer();
  return (el) => pack.add(el).bytes;
}

/** The file for these elements. */
export function packMap(elements: ElementSnapshot[], omitted = 0): ElementMap {
  const pack = packer();
  const packed = elements.map((el) => pack.add(el).element);
  return { version: ELEMENT_MAP_VERSION, styles: pack.styles, elements: packed, ...(omitted > 0 && { omitted }) };
}

// --- Reading it back ---

type Fields = Record<string, unknown>;

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const coord = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_SIDE;
const side = (v: unknown) => coord(v) && (v as number) >= 0;

function isRect(v: unknown): v is Rect {
  return isObject(v) && coord(v.x) && coord(v.y) && side(v.width) && side(v.height);
}

/** Props a map written before the panel had them may not hold: read as ''. */
const LATER_PROPS = new Set<StyleProp>(['border-width', 'border-style', 'border-color', 'box-shadow']);
/** A shadow of several layers is longer than any other value. */
const MAX_SHADOW_STYLE = 1000;

const isStyle = (v: Fields, p: StyleProp) =>
  (v[p] === undefined && LATER_PROPS.has(p)) || text(v[p], p === 'box-shadow' ? MAX_SHADOW_STYLE : MAX_STYLE);

function isStyles(v: unknown): v is ElementSnapshot['styles'] {
  return isObject(v) && STYLE_PROPS.every((p) => isStyle(v, p));
}

const isAncestors = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_ANCESTORS && v.every((a) => text(a, MAX_LABEL));

function namesOk(v: Fields): boolean {
  return (
    text(v.id, MAX_ID) &&
    !!v.id &&
    text(v.tag, MAX_TAG) &&
    !!v.tag &&
    text(v.selector, MAX_SELECTOR) &&
    text(v.classes, MAX_CLASSES) &&
    typeof v.text === 'string' &&
    typeof v.html === 'string' &&
    text(v.page, MAX_PAGE)
  );
}

function layoutOk(v: Fields): boolean {
  const similar = v.similar;
  const count = typeof similar === 'number' && Number.isInteger(similar) && similar >= 1 && similar <= MAX_SIMILAR;
  return isStyles(v.styles) && text(v.display, MAX_STYLE) && isRect(v.rect) && isAncestors(v.ancestors) && count;
}

/** A shape's paint: its fill and stroke as the page computed them, or null when they aren't both short text. */
function parsePaint(v: unknown): ElementSnapshot['paint'] | null {
  return isObject(v) && text(v.fill, MAX_STYLE) && text(v.stroke, MAX_STYLE)
    ? { fill: v.fill, stroke: v.stroke }
    : null;
}

/** One element from untrusted JSON, with only the fields a snapshot has; null when any is wrong. */
function parseElement(v: unknown): ElementSnapshot | null {
  if (!isObject(v) || !namesOk(v) || !layoutOk(v)) return null;
  const styles = Object.fromEntries(STYLE_PROPS.map((p) => [p, (v.styles as Fields)[p] ?? '']));
  const r = v.rect as Rect;
  const paint = parsePaint(v.paint);
  return forMap({
    ...(paint && { paint }),
    ...boundedNames(v.tokens, v.setBy),
    id: v.id as string,
    tag: v.tag as string,
    selector: v.selector as string,
    classes: v.classes as string,
    text: v.text as string,
    html: v.html as string,
    page: v.page as string,
    styles: styles as ElementSnapshot['styles'],
    display: v.display as string,
    rect: { x: r.x, y: r.y, width: r.width, height: r.height },
    ancestors: [...(v.ancestors as string[])],
    overridden: [],
    similar: v.similar as number,
  });
}

/** An element with the styles its number names in the table; one that names none keeps the number, and is refused. */
function unpacked(item: unknown, table: unknown[]): unknown {
  if (!isObject(item) || typeof item.styles !== 'number' || !Number.isInteger(item.styles)) return item;
  return item.styles >= 0 && item.styles < table.length ? { ...item, styles: table[item.styles] } : item;
}

/** How many elements the file says there was no room for; 0 unless it's a plain count. */
export function mapOmitted(data: unknown): number {
  const n = isObject(data) ? data.omitted : undefined;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= MAX_SIMILAR ? n : 0;
}

/**
 * The elements of a map from untrusted JSON, in its order. An element that can't be read, or whose id came earlier, is
 * left out; past the limits the rest are. Null when it isn't a map at all.
 */
export function parseElementMap(data: unknown): ElementSnapshot[] | null {
  if (!isObject(data) || data.version !== ELEMENT_MAP_VERSION || !Array.isArray(data.elements)) return null;
  const table = Array.isArray(data.styles) ? data.styles : [];
  const out: ElementSnapshot[] = [];
  const ids = new Set<string>();
  const sizeOf = byteCounter();
  let bytes = 0;
  for (const item of data.elements) {
    if (out.length >= MAX_ELEMENTS) break;
    const el = parseElement(unpacked(item, table));
    if (!el || ids.has(el.id)) continue;
    bytes += sizeOf(el);
    if (bytes > MAX_ELEMENT_BYTES) break;
    ids.add(el.id);
    out.push(el);
  }
  return out;
}

// --- Pointing at it ---

const area = (r: Rect) => r.width * r.height;
const holds = (r: Rect, p: { x: number; y: number }) =>
  p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;
const within = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

/** What's under a point: the smallest box holding it, and of two the same size, the later, as it's drawn on top. */
export function elementAt(elements: ElementSnapshot[], point: { x: number; y: number }): ElementSnapshot | null {
  let best: ElementSnapshot | null = null;
  for (const el of elements) {
    if (holds(el.rect, point) && (!best || area(el.rect) <= area(best.rect))) best = el;
  }
  return best;
}

// Parent and child go by the page's own tree, as the inspector's buttons do, rather than by boxes: a menu, a badge or
// anything positioned sits outside its parent's box. Each element has its ancestors' labels (`div#id.a.b`, from the
// root down), so an ancestor is an element earlier in the list whose own labels lead to it. In document order the
// nearest such one is the closest ancestor in the map. Labels can repeat, so when an ancestor was left out (hidden, or
// no size) a same-named element just before it can stand in; boxes are only the fallback.

const ID_ONLY = /^#([A-Za-z][\w-]*)$/;

/** The element's id, when its selector shows it: a selector names an element by its id when it can. */
function idOf(el: ElementSnapshot): string | undefined {
  return ID_ONLY.exec(el.selector.split(' >>> ').at(-1) ?? '')?.[1];
}

/** Whether an ancestor's label is this element's, as the inspector writes one (`label` in snapshot.ts). */
function labelIs(label: string, el: ElementSnapshot): boolean {
  const classes = el.classes
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((c) => `.${c}`)
    .join('');
  const id = idOf(el);
  if (id !== undefined) return label === `${el.tag}#${id}${classes}`;
  // An id a selector can't use (`:r1:`, from React) is in the label but not the selector.
  return label === el.tag + classes || (label.startsWith(`${el.tag}#`) && label.endsWith(classes));
}

/** Whether `el` is the element these labels, from the root down, lead to. */
function leadsTo(labels: string[], el: ElementSnapshot): boolean {
  const depth = el.ancestors.length;
  if (labels.length !== depth + 1 || !labelIs(labels[depth], el)) return false;
  return el.ancestors.every((a, i) => a === labels[i]);
}

/** Whether `el` is below `top` in the page's tree, by labels. */
function isBelow(el: ElementSnapshot, top: ElementSnapshot): boolean {
  const depth = top.ancestors.length;
  return el.ancestors.length > depth && leadsTo(el.ancestors.slice(0, depth + 1), top);
}

function parentByBox(elements: ElementSnapshot[], at: number): ElementSnapshot | null {
  const el = elements[at];
  let best: ElementSnapshot | null = null;
  for (const other of elements.slice(0, at)) {
    if (within(el.rect, other.rect) && (!best || area(other.rect) <= area(best.rect))) best = other;
  }
  return best;
}

/** The closest ancestor of `element` in the map, for the panel's parent button; null at the top. */
export function parentOf(elements: ElementSnapshot[], element: ElementSnapshot): ElementSnapshot | null {
  const at = elements.indexOf(element);
  if (at <= 0) return null;
  for (let i = at - 1; i >= 0; i--) {
    if (isBelow(element, elements[i])) return elements[i];
  }
  return element.ancestors.length ? parentByBox(elements, at) : null;
}

/**
 * The first child of `element` in the map, for the panel's child button. What's below an element comes straight after
 * it in document order, and the first of it has `element` as its closest ancestor in the map, even when what was
 * between them in the page was left out.
 */
export function firstChildOf(elements: ElementSnapshot[], element: ElementSnapshot): ElementSnapshot | null {
  const at = elements.indexOf(element);
  const next = at < 0 ? undefined : elements[at + 1];
  return next && isBelow(next, element) ? next : null;
}
