// What's on a page, for a picture of it on a published board (SPEC.md phase 8, "Inspecting"): run in the browser
// that takes the picture (server/screenshot.ts), never in a screen. It reports each element through the inspector's
// own `snapshot`, so pointing at the picture reads as pointing at the page does. Built on its own to
// dist/inspector-capture.js, strict code run by `eval`, so even its name stays out of the page. It changes nothing on
// the page, and is run after the picture all the same.

import { boundedNames, forMap, MAX_ELEMENT_BYTES, MAX_ELEMENTS, NAME_PROPS } from '../shared/elementMap.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { mostProminent } from './prominent.ts';
import { classesSetting } from './setByClass.ts';
import { snapshot } from './snapshot.ts';
import { MAX_RULES, usedTokens } from './usedTokens.ts';

/** Nothing to see in these, or in anything in them. */
const SKIP = new Set(['head', 'script', 'style', 'noscript', 'template', 'meta', 'link', 'title', 'base']);
/** What's inside a `math` is part of it. An `svg`'s shapes are kept apart (`shapesIn`): they only go in when there's room. */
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
 * What goes in the map: every ordinary element first (the most prominent of them past the limit), then the shapes of
 * the page's svgs into whatever room is left, the largest first; all in document order.
 */
export function chosen<T extends { area: number; shape: boolean }>(found: T[], limit: number): T[] {
  const ordinary = mostProminent(
    found.filter((f) => !f.shape),
    limit,
  );
  const shapes = mostProminent(
    found.filter((f) => f.shape),
    limit - ordinary.length,
  );
  const keep = new Set<T>([...ordinary, ...shapes]);
  return found.filter((f) => keep.has(f));
}

/** Past this share of the byte limit, elements go without their names, which are what the limit gives up first. */
const NAMES_UNTIL = 0.8;

/** The tokens and classes behind an element's values, bounded as the viewer will read them. */
const namesOf = (el: Element) => boundedNames(usedTokens(el), classesSetting(el, NAME_PROPS, MAX_RULES));

/**
 * The elements on the top `width` × `height` of the page, with boxes from the page's top left, as the picture is
 * taken, and the shapes inside its svgs when there is room (4 px each way at least; `chosen`). Past the map's limits it keeps the ones with the most of themselves on the picture, in document order, so the
 * bottom of a busy page isn't the part that goes (prominent.ts); the byte limit still stops at the last that fit.
 */
export function collect(width: number, height: number): ElementSnapshot[] {
  const picture = { width, height };
  // A page that scrolled itself still has its picture taken from the top.
  const shift = { x: window.scrollX, y: window.scrollY };
  const out: ElementSnapshot[] = [];
  let bytes = 2;
  for (const { el } of chosen(onThePicture(picture, shift), MAX_ELEMENTS)) {
    const names = bytes < MAX_ELEMENT_BYTES * NAMES_UNTIL ? namesOf(el) : {};
    const element = forMap({ ...snapshot(el, `e${out.length + 1}`, []), ...names }, shift);
    bytes += JSON.stringify(element).length + 1;
    if (bytes > MAX_ELEMENT_BYTES) break;
    out.push(element);
  }
  return out;
}
