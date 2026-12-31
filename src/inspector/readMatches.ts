// Reads elements that are alike, for making a component of them (SPEC.md, "Make a component"): the words, pictures,
// links and colours in each by where they are in it, and what each looks like, to compare once the component is there.
// Only what the page shows is read: nothing a person typed in a field, and nothing marked private.

import {
  MAX_CLASSES,
  MAX_READ_MATCHES,
  MAX_READ_PARTS,
  MAX_READ_VALUE,
  MAX_TAGS,
  type MatchPart,
  type MatchRead,
  type MatchRef,
} from '../shared/makeComponent.ts';
import { type Rect, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { isSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { clip } from '../shared/text.ts';
import { around } from './contents.ts';
import { markedPrivate, underPrivate } from './pagePrivate.ts';
import { readLook } from './readLook.ts';
import { selectorFor } from './selectorFor.ts';
import { counts } from './similarMarks.ts';
import { resolveSelector, styleValue } from './snapshot.ts';
import { real } from './unshadowed.ts';

/** How many elements of one match are looked at. */
const MAX_WALKED = 300;
/** What a person fills in: their words, not the page's. */
const FIELDS = new Set(['input', 'textarea', 'select', 'option', 'datalist', 'output']);

/** Words a class says what it's for with. Any other class may be about looks alone (`flex`, `text-lg`). */
const SAYS = new Set(
  'amount author avatar badge body caption category city code comment company content copy count cover currency date description detail details duration email excerpt heading headline icon id image img info initials intro label lead link location logo message meta name note number percent phone photo picture portrait preview price quantity quote rating role score sku stat status subheading subtitle summary tag tagline text thumb thumbnail time title total type unit user username value year'.split(
    ' ',
  ),
);

const lastWord = (cls: string): string =>
  cls
    .split(/[-_]+|(?<=[a-z])(?=[A-Z])/)
    .at(-1)
    ?.toLowerCase() ?? '';

/** The class that says what an element is for, if one does. */
const saidOf = (el: Element): string | undefined =>
  stableClassNames(real(el, 'getAttribute')('class') ?? '').find(
    (c) => /^[A-Za-z][\w-]{0,79}$/.test(c) && SAYS.has(lastWord(c)),
  );

const hintOf = (el: Element): string => saidOf(el) ?? real(el, 'localName').slice(0, 80);

/** Of a long value enough is kept to tell that it was cut. */
const tidy = (s: string): string =>
  s
    .slice(0, MAX_READ_VALUE * 20)
    .replace(/\s+/g, ' ')
    .trim();

/** The words directly in an element, as they read: less those of what is in it, which leave a space. */
function ownWords(el: Element): string {
  let words = '';
  for (let n = real(el, 'firstChild'); n && words.length <= MAX_READ_VALUE * 2; n = real(n, 'nextSibling')) {
    if (n.nodeType === Node.TEXT_NODE) words += (n.nodeValue ?? '').slice(0, MAX_READ_VALUE * 100).replace(/\s+/g, ' ');
    else if (n.nodeType === Node.ELEMENT_NODE) words += ' ';
  }
  return tidy(words);
}

/** What was left unread of a match, and why. */
interface Unread {
  /** Too much is in it, or a value was too long. */
  more: boolean;
  /** Something in it is private, or for a person to fill in. */
  hidden: boolean;
}

const isHidden = (el: Element): boolean => FIELDS.has(real(el, 'localName')) || markedPrivate(el);

/** Where an element is in its match: the child positions that lead to it, how many children there are at each, and its tags. */
type Spot = Pick<MatchPart, 'path' | 'among' | 'tagOnly' | 'tags'>;

const step = (to: string | undefined, n: number): string => (to ? `${to}.${n}` : `${n}`);

/** The tags that lead to each child, for one that is alone of its tag there, as is all it's in. */
function tagsTo(children: Element[], { path, tags }: Spot): (child: Element) => Pick<Spot, 'tags'> {
  if (path && !tags) return () => ({});
  const often = new Map<string, number>();
  for (const child of children) often.set(real(child, 'localName'), (often.get(real(child, 'localName')) ?? 0) + 1);
  return (child) => {
    const tag = real(child, 'localName');
    const to = tags ? `${tags}/${tag}` : tag;
    return often.get(tag) === 1 && to.length <= MAX_TAGS ? { tags: to } : {};
  };
}

/** What is in an element, each with its spot, less what doesn't count or isn't read, which is noted. */
function readable(el: Element, at: Spot, unread: Unread): [Element, Spot][] {
  const inside: [Element, Spot][] = [];
  const children = [...real(el, 'children')];
  const among = step(at.among, Math.min(children.length, 99_999));
  const tagsOf = tagsTo(children, at);
  children.slice(0, MAX_WALKED).forEach((child, i) => {
    if (!counts(child)) return;
    if (isHidden(child)) unread.hidden = true;
    else inside.push([child, { path: step(at.path, i), among, ...tagsOf(child) }]);
  });
  return inside;
}

/** Every element of a match with its spot, less fields, what is private and what doesn't count. */
function* within(root: Element, unread: Unread): Generator<[Element, Spot]> {
  const next: [Element, Spot][] = [[root, { path: '' }]];
  let left = MAX_WALKED;
  for (let at = next.pop(); at; at = next.pop()) {
    if (left-- <= 0) {
      unread.more = true;
      return;
    }
    yield at;
    next.push(...readable(at[0], at[1], unread).reverse());
  }
}

function contentOf(el: Element, spot: Spot): MatchPart[] {
  const tag = real(el, 'localName');
  const get = real(el, 'getAttribute');
  const parts: MatchPart[] = [];
  const add = (kind: MatchPart['kind'], value: string | null, hint = hintOf(el)) => {
    const said = tidy(value ?? '');
    if (said) parts.push({ ...spot, kind, value: said, hint });
  };
  if (tag === 'img') add('image', get('src'));
  if (tag === 'use') add('image', get('href') ?? get('xlink:href'));
  if (tag === 'a') add('link', get('href'));
  add('text', get('alt'), 'alt');
  add('text', get('aria-label'), 'aria-label');
  add('text', ownWords(el));
  return parts;
}

const CLEAR = /^(transparent|rgba\(0, 0, 0, 0\)|)$/;

function coloursOf(el: Element, spot: Spot, hasWords: boolean): MatchPart[] {
  const cs = getComputedStyle(el);
  const ground = styleValue(cs, 'background-color');
  const parts: MatchPart[] = [];
  const of = hintOf(el);
  const add = (hint: string, value: string) => parts.push({ ...spot, kind: 'colour', value: tidy(value), hint, of });
  if (hasWords) add('color', styleValue(cs, 'color'));
  if (!CLEAR.test(ground)) add('background', ground);
  return parts;
}

const isCut = ({ value }: MatchPart): boolean => value.length > MAX_READ_VALUE;

function partsOf(root: Element): Unread & { parts: MatchPart[] } {
  if (underPrivate(root) || isHidden(root)) return { parts: [], more: false, hidden: true };
  const content: MatchPart[] = [];
  const colours: MatchPart[] = [];
  const unread = { more: false, hidden: false };
  for (const [el, at] of within(root, unread)) {
    // What it says comes before its colours, should there be too much of both.
    if (content.length > MAX_READ_PARTS) break;
    const spot = { ...at, ...(at.path && !saidOf(el) && { tagOnly: true as const }) };
    const parts = contentOf(el, spot);
    content.push(...parts);
    const hasWords = parts.some((p) => p.kind === 'text');
    if (colours.length <= MAX_READ_PARTS) colours.push(...coloursOf(el, spot, hasWords));
  }
  const all = [...content, ...colours];
  return {
    parts: all.slice(0, MAX_READ_PARTS).map((p) => ({ ...p, value: clip(p.value, MAX_READ_VALUE) })),
    more: unread.more || all.length > MAX_READ_PARTS || all.some(isCut),
    hidden: unread.hidden,
  };
}

/** The element's box from the top left of the page, wherever the page and the boxes around it are scrolled to. */
function boxOf(el: Element): Rect {
  const { x, y, width, height } = el.getBoundingClientRect();
  let [left, top] = [x, y];
  for (let up = real(el, 'parentElement'); up; up = real(up, 'parentElement')) {
    left += real(up, 'scrollLeft') || 0;
    top += real(up, 'scrollTop') || 0;
  }
  return { x: left, y: top, width, height };
}

/** Where an element is by child positions from the root of the document, with its tag; '' in a shadow root. */
function placeOf(el: Element): string {
  const steps: number[] = [];
  let at = el;
  for (let up = real(at, 'parentElement'); up; up = real(at, 'parentElement')) {
    steps.unshift([...real(up, 'children')].indexOf(at));
    at = up;
  }
  return at === document.documentElement && steps.length && steps.length <= 256
    ? `${steps.join('/')} ${real(el, 'localName')}`
    : '';
}

/** The element at a place, if it's still of that tag. */
function atPlace(at: string): Element | null {
  const [steps, tag] = at.split(' ');
  if (!tag) return null;
  let el: Element | undefined = document.documentElement;
  for (const step of steps.split('/')) el = el && real(el, 'children')[Number(step)];
  return el && real(el, 'localName') === tag ? el : null;
}

/** Where its page says it is written, and what it is in. */
function writtenOf(el: Element): Pick<MatchRead, 'source' | 'around'> {
  const source = real(el, 'getAttribute')(SOURCE_ATTRIBUTE);
  if (!isSourcePlace(source)) return {};
  const outer = around(el);
  return { source, ...(isSourcePlace(outer) && { around: outer }) };
}

function readMatch(el: Element): MatchRead {
  const cs = getComputedStyle(el);
  const selector = selectorFor(el);
  const { parts, more, hidden } = partsOf(el);
  return {
    selector,
    ...(resolveSelector(selector) !== el && { ambiguous: true }),
    at: placeOf(el),
    page: location.pathname + location.search + location.hash,
    classes: (real(el, 'getAttribute')('class') ?? '').slice(0, MAX_CLASSES),
    ...writtenOf(el),
    rect: boxOf(el),
    styles: Object.fromEntries(STYLE_PROPS.map((prop) => [prop, styleValue(cs, prop)])) as Record<StyleProp, string>,
    parts,
    ...(more && { more: true }),
    ...(hidden && { hidden: true }),
  };
}

export const readMatches = (els: readonly Element[]): MatchRead[] => els.slice(0, MAX_READ_MATCHES).map(readMatch);

const CELL = 'data-canvas-cell';
/** What a cell of a sheet has once it is drawn, or won't be (server/claude/sheetPage.ts). */
const CELL_IS_OVER = [`${CELL}-ready`, `${CELL}-error`, `${CELL}-empty`];

/** What is to be known of one before it is compared: that it may not be all there yet, and that it isn't the only one. */
function cellSays(
  el: Element,
  { arrived, isSheet }: { arrived: boolean; isSheet: boolean },
): Pick<MatchRead, 'drawing' | 'twice'> {
  const has = (name: string) => real(el, 'hasAttribute')(name);
  const isWaiting = isSheet && has(CELL) && !CELL_IS_OVER.some(has);
  const name = real(el, 'getAttribute')(CELL);
  const isTwin = (other: Element) => other !== el && real(other, 'getAttribute')(CELL) === name;
  const twice = name !== null && [...document.querySelectorAll(`[${CELL}]`)].some(isTwin);
  return { ...((!arrived || isWaiting) && { drawing: true }), ...(twice && { twice: true }) };
}

/**
 * The same ones read again, in their order, with null for one that's gone. The component may have given them other
 * classes, so one its selector doesn't find is looked for where it was: there, and of the same tag, or not at all.
 * These are to be compared, so each has its look; `wears` says which elements have the preview of an edit on them.
 */
export function readAgain(
  refs: readonly MatchRef[],
  wears?: (el: Element) => boolean,
  how: { arrived: boolean; isSheet: boolean } = { arrived: true, isSheet: false },
): (MatchRead | null)[] {
  return refs.slice(0, MAX_READ_MATCHES).map(({ selector, ambiguous, at }) => {
    const named = ambiguous ? null : resolveSelector(selector);
    const tag = at.split(' ')[1];
    const el = named && (!tag || real(named, 'localName') === tag) ? named : atPlace(at);
    return el && { ...readMatch(el), ...cellSays(el, how), look: readLook(el, wears) };
  });
}
