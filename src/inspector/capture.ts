// What's on a page, for a picture of it on a published board (SPEC.md phase 8, "Inspecting"): run in the browser
// that takes the picture (server/screenshot.ts), never in a screen. It reports each element through the inspector's
// own `snapshot`, so pointing at the picture reads as pointing at the page does. Built on its own to
// dist/inspector-capture.js, strict code run by `eval`, so even its name stays out of the page. It changes nothing on
// the page, and is run after the picture all the same. `wearTokens` and `cover`, run before it, are what does.

import {
  boundedNames,
  byteCounter,
  forMap,
  MAX_ELEMENT_BYTES,
  MAX_ELEMENTS,
  NAME_PROPS,
} from '../shared/elementMap.ts';
import { type Covered, type EmptyFields, MASKED } from '../shared/privacy.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { arePrivate, coverPrivate } from './coverPrivate.ts';
import { leaveOut, leavingOut, markedPrivate } from './pagePrivate.ts';
import { takeOrder, withShapes } from './prominent.ts';
import { classesSetting } from './setByClass.ts';
import { similarCounter, snapshot } from './snapshot.ts';
import { TokenPreview } from './tokens.ts';
import { MAX_RULES, usedTokens } from './usedTokens.ts';

/** Nothing to see in these, or in anything in them. */
const SKIP = new Set(['head', 'script', 'style', 'noscript', 'template', 'meta', 'link', 'title', 'base']);
/** What's inside a `math` is part of it. An `svg`'s shapes are kept apart (`shapesIn`), in a share of the map's room (`SHAPE_SHARE`). */
const WHOLE = new Set(['svg', 'math']);
/** The shapes of an `svg` that can be pointed at, and `g` only when it paints something of its own. */
const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'text', 'use', 'g']);
/** A shape smaller than this each way on the picture is a speck. */
export const MIN_SHAPE = 4;

/** An element worth a look, with the shapes of an `svg` told from the ordinary elements around it. */
interface Candidate {
  el: Element;
  shape: boolean;
}

/** A `g` is a shape only when it sets a fill of its own; its children are what has one otherwise. */
const paintsItself = (el: Element) =>
  el.tagName.toLowerCase() !== 'g' || el.hasAttribute('fill') || !!(el as SVGElement).style?.fill;

/** The shapes inside an `svg`, in document order. */
function shapesIn(svg: Element, out: Candidate[]): void {
  for (const el of svg.querySelectorAll('*')) {
    if (SHAPES.has(el.tagName.toLowerCase()) && paintsItself(el)) out.push({ el, shape: true });
  }
}

/** Every element worth a look, in document order, an open shadow root's after its host; an svg's shapes after the svg. */
function inOrder(root: Element | ShadowRoot, out: Candidate[]): Candidate[] {
  for (const el of root.children) {
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag)) continue;
    out.push({ el, shape: false });
    // What a page marks private has one place in the map, for its box, and none for anything in it.
    if (markedPrivate(el)) continue;
    if (tag === 'svg') shapesIn(el, out);
    if (WHOLE.has(tag)) continue;
    if (el.shadowRoot) inOrder(el.shadowRoot, out);
    inOrder(el, out);
  }
  return out;
}

function shows(el: Element): boolean {
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true });
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden';
}

type Box = { x: number; y: number; width: number; height: number };

/** Has a size, and some of it is on the picture. */
const onPicture = (r: Box, picture: { width: number; height: number }) =>
  r.width > 0 && r.height > 0 && r.x + r.width > 0 && r.y + r.height > 0 && r.x < picture.width && r.y < picture.height;

/** The part of a box that is on the picture, in px². */
function pictured(r: Box, picture: { width: number; height: number }): number {
  const w = Math.min(r.x + r.width, picture.width) - Math.max(r.x, 0);
  const h = Math.min(r.y + r.height, picture.height) - Math.max(r.y, 0);
  return Math.max(0, w) * Math.max(0, h);
}

/** Every element worth recording that is on the picture, in document order, with how much of it is. */
function onThePicture(picture: { width: number; height: number }, shift: { x: number; y: number }) {
  const found: { el: Element; area: number; shape: boolean }[] = [];
  for (const { el, shape } of inOrder(document.documentElement, [])) {
    const r = el.getBoundingClientRect();
    const box = { x: r.x + shift.x, y: r.y + shift.y, width: r.width, height: r.height };
    if (shape && (r.width < MIN_SHAPE || r.height < MIN_SHAPE)) continue;
    if (onPicture(box, picture) && shows(el)) found.push({ el, area: pictured(box, picture), shape });
  }
  return found;
}

/**
 * Of the map's places, what is kept for the shapes of a page's svgs, when the page has more elements of its own than
 * the map holds: so icons can still be pointed at.
 */
export const SHAPE_SHARE = Math.round(MAX_ELEMENTS / 25);

/** Past this share of the byte limit, elements go without their names, which are what the limit gives up first. */
const NAMES_UNTIL = 0.8;

/** The tokens and classes behind an element's values, bounded as the viewer will read them. */
const namesOf = (el: Element) => boundedNames(usedTokens(el), classesSetting(el, NAME_PROPS, MAX_RULES));

/** A marked element as a map has it: where it is and how it is laid out, and nothing it has or says. */
const withoutSaying = (e: ElementSnapshot): ElementSnapshot => ({
  ...e,
  classes: '',
  text: '',
  html: `<${e.tag} ${MASKED}>`,
});

/** What a picture's map is made of, and how many elements there was no room for. */
export interface Collected {
  elements: ElementSnapshot[];
  omitted: number;
}

/**
 * The elements on the top `width` × `height` of the page, with boxes from the page's top left, as the picture is
 * taken, and the shapes inside its svgs, 4 px each way at least, some places kept for them (`withShapes`). They are
 * taken the ones with the most of themselves on the picture first, until the map's count or bytes run out
 * (prominent.ts), so the bottom of a busy page isn't the part that goes, and are given in document order. `selectors` are
 * what the project leaves out (`.canvas/private.json`), beside what the page marks.
 */
export function collect(width: number, height: number, selectors: string[] = []): Collected {
  leaveOut(selectors);
  const picture = { width, height };
  // A page that scrolled itself still has its picture taken from the top.
  const shift = { x: window.scrollX, y: window.scrollY };
  const found = onThePicture(picture, shift).map((f, order) => ({ ...f, order }));
  const similar = similarCounter();
  const sizeOf = byteCounter();
  const taken: { order: number; element: ElementSnapshot }[] = [];
  let bytes = 2;
  for (const { el, order } of takeOrder(withShapes(found, MAX_ELEMENTS, SHAPE_SHARE), SHAPE_SHARE)) {
    const said = snapshot(el, `e${MAX_ELEMENTS}`, [], false, similar);
    const names = bytes < MAX_ELEMENT_BYTES * NAMES_UNTIL && !markedPrivate(el) ? namesOf(el) : {};
    const element = forMap(markedPrivate(el) ? withoutSaying(said) : { ...said, ...names }, shift);
    bytes += sizeOf(element);
    if (bytes > MAX_ELEMENT_BYTES) break;
    taken.push({ order, element });
  }
  const elements = taken.sort((a, b) => a.order - b.order).map((t, i) => ({ ...t.element, id: `e${i + 1}` }));
  return { elements, omitted: found.length - elements.length };
}

/** The waiting design token edits' values, shown on the page by the canvas's own preview before its picture is taken. */
export function wearTokens(tokens: { name: string; value: string; selector?: string }[]): void {
  const preview = new TokenPreview(document);
  for (const { name, value, selector } of tokens) preview.set(name, value, selector);
}

/** Cover what the page marks private and what the project names, before the page's picture is taken. */
export function cover(selectors: string[], find: string[] = [], fields: EmptyFields = 'secret'): Covered {
  leaveOut(selectors);
  const known = leavingOut();
  const bad = selectors.find((s) => !known.includes(s));
  // Named by a person to be left out, so a picture that can't tell what it names isn't taken.
  if (bad !== undefined) throw new Error(`.canvas/private.json has “${bad}”, which isn’t a selector.`);
  return { ...coverPrivate(fields), found: arePrivate(find) };
}
