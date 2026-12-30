// Reads elements that are alike, for making a component of them (SPEC.md, "Make a component"): the words, pictures,
// links and colours in each by where they are in it, and what each looks like, to compare once the component is there.
// Only what the page shows is read: nothing a person typed in a field, and nothing marked private.

import {
  MAX_CLASSES,
  MAX_READ_MATCHES,
  MAX_READ_PARTS,
  MAX_READ_VALUE,
  type MatchPart,
  type MatchRead,
  type MatchRef,
} from '../shared/makeComponent.ts';
import { type Rect, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { isSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { clip } from '../shared/text.ts';
import { around } from './contents.ts';
import { inLayer } from './inLayer.ts';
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

function hintOf(el: Element): string {
  const classes = stableClassNames(real(el, 'getAttribute')('class') ?? '');
  const said = classes.find((c) => /^[A-Za-z][\w-]{0,79}$/.test(c) && SAYS.has(lastWord(c)));
  return said ?? real(el, 'localName').slice(0, 80);
}

const tidy = (s: string): string => clip(s.replace(/\s+/g, ' ').trim(), MAX_READ_VALUE);

/** The words directly in an element, less those of what is in it. */
function ownWords(el: Element): string {
  let words = '';
  for (const n of real(el, 'childNodes')) {
    if (n.nodeType === Node.TEXT_NODE) words += ` ${(n.nodeValue ?? '').trim().slice(0, MAX_READ_VALUE + 1)}`;
    if (words.length > MAX_READ_VALUE * 2) break;
  }
  return tidy(words);
}

/** Every element of a match with its path, less fields, what is private and what doesn't count; null where it stops short. */
function* within(root: Element): Generator<[Element, string] | null> {
  const next: [Element, string][] = [[root, '']];
  let left = MAX_WALKED;
  for (let at = next.pop(); at; at = next.pop()) {
    if (left-- <= 0) return yield null;
    yield at;
    const [el, path] = at;
    const inside = [...real(el, 'children')].slice(0, MAX_WALKED).map((c, i) => [c, i] as const);
    for (const [child, i] of inside.reverse()) {
      if (counts(child) && !FIELDS.has(real(child, 'localName')) && !markedPrivate(child))
        next.push([child, path ? `${path}.${i}` : `${i}`]);
    }
  }
}

function contentOf(el: Element, path: string): MatchPart[] {
  const tag = real(el, 'localName');
  const get = real(el, 'getAttribute');
  const parts: MatchPart[] = [];
  const add = (kind: MatchPart['kind'], value: string) => {
    if (value) parts.push({ path, kind, value, hint: hintOf(el) });
  };
  if (tag === 'img') add('image', tidy(get('src') ?? ''));
  if (tag === 'a') add('link', tidy(get('href') ?? ''));
  add('text', ownWords(el));
  return parts;
}

const CLEAR = /^(transparent|rgba\(0, 0, 0, 0\)|)$/;

function coloursOf(el: Element, path: string, hasWords: boolean): MatchPart[] {
  const cs = getComputedStyle(el);
  const ground = styleValue(cs, 'background-color');
  const parts: MatchPart[] = [];
  const add = (hint: string, value: string) => parts.push({ path, kind: 'colour', value: tidy(value), hint });
  if (hasWords) add('color', styleValue(cs, 'color'));
  if (!CLEAR.test(ground)) add('background', ground);
  return parts;
}

function partsOf(root: Element): { parts: MatchPart[]; more: boolean } {
  if (underPrivate(root) || FIELDS.has(real(root, 'localName'))) return { parts: [], more: false };
  const content: MatchPart[] = [];
  const colours: MatchPart[] = [];
  let more = false;
  for (const at of within(root)) {
    // What it says comes before its colours, should there be too much of both.
    if (at === null || content.length > MAX_READ_PARTS) {
      more = true;
      break;
    }
    const parts = contentOf(...at);
    content.push(...parts);
    if (colours.length <= MAX_READ_PARTS)
      colours.push(
        ...coloursOf(
          ...at,
          parts.some((p) => p.kind === 'text'),
        ),
      );
  }
  const all = [...content, ...colours];
  return { parts: all.slice(0, MAX_READ_PARTS), more: more || all.length > MAX_READ_PARTS };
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

/** What its page says of where it is written, and what the canvas needs to know whether that is a component. */
function writtenOf(el: Element): Pick<MatchRead, 'source' | 'classes' | 'around'> {
  const source = real(el, 'getAttribute')(SOURCE_ATTRIBUTE);
  if (!isSourcePlace(source)) return {};
  const outer = around(el);
  return {
    source,
    classes: (real(el, 'getAttribute')('class') ?? '').slice(0, MAX_CLASSES),
    ...(isSourcePlace(outer) && { around: outer }),
  };
}

function readMatch(el: Element): MatchRead {
  const cs = getComputedStyle(el);
  const selector = selectorFor(el);
  const { parts, more } = partsOf(el);
  return {
    selector,
    ...(resolveSelector(selector) !== el && { ambiguous: true }),
    at: placeOf(el),
    page: location.pathname + location.search + location.hash,
    ...writtenOf(el),
    rect: boxOf(el),
    styles: Object.fromEntries(STYLE_PROPS.map((prop) => [prop, styleValue(cs, prop)])) as Record<StyleProp, string>,
    parts,
    ...(more && { more }),
    ...(inLayer(el) && { inLayer: true }),
  };
}

export const readMatches = (els: readonly Element[]): MatchRead[] => els.slice(0, MAX_READ_MATCHES).map(readMatch);

/**
 * The same ones read again, in their order, with null for one that's gone. The component may have given them other
 * classes, so one its selector doesn't find is looked for where it was: there, and of the same tag, or not at all.
 * These are to be compared, so each has its look; `wears` says which elements have the preview of an edit on them.
 */
export function readAgain(refs: readonly MatchRef[], wears?: (el: Element) => boolean): (MatchRead | null)[] {
  return refs.slice(0, MAX_READ_MATCHES).map(({ selector, ambiguous, at }) => {
    const named = ambiguous ? null : resolveSelector(selector);
    const tag = at.split(' ')[1];
    const el = named && (!tag || real(named, 'localName') === tag) ? named : atPlace(at);
    return el && { ...readMatch(el), look: readLook(el, wears) };
  });
}
