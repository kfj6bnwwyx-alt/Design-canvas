// What's on a page, for a picture of it on a published board (SPEC.md phase 8, "Inspecting"): run in the browser
// that takes the picture (server/screenshot.ts), never in a screen. It reports each element through the inspector's
// own `snapshot`, so pointing at the picture reads as pointing at the page does. Built on its own to
// dist/inspector-capture.js, strict code run by `eval`, so even its name stays out of the page. It changes nothing on
// the page, and is run after the picture all the same.

import { forMap, MAX_ELEMENT_BYTES, MAX_ELEMENTS } from '../shared/elementMap.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { mostProminent } from './prominent.ts';
import { snapshot } from './snapshot.ts';

/** Nothing to see in these, or in anything in them. */
const SKIP = new Set(['head', 'script', 'style', 'noscript', 'template', 'meta', 'link', 'title', 'base']);
/** Pointing at an icon is pointing at the icon, not its paths, which would use up the limit fast. */
const WHOLE = new Set(['svg', 'math']);

/** Every element worth a look, in document order, an open shadow root's after its host. */
function inOrder(root: Element | ShadowRoot, out: Element[]): Element[] {
  for (const el of root.children) {
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag)) continue;
    out.push(el);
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
  const found: { el: Element; area: number }[] = [];
  for (const el of inOrder(document.documentElement, [])) {
    const r = el.getBoundingClientRect();
    const box = { x: r.x + shift.x, y: r.y + shift.y, width: r.width, height: r.height };
    if (onPicture(box, picture) && shows(el)) found.push({ el, area: pictured(box, picture) });
  }
  return found;
}

/**
 * The elements on the top `width` × `height` of the page, with boxes from the page's top left, as the picture is
 * taken. Past the map's limits it keeps the ones with the most of themselves on the picture, in document order, so the
 * bottom of a busy page isn't the part that goes (prominent.ts); the byte limit still stops at the last that fit.
 */
export function collect(width: number, height: number): ElementSnapshot[] {
  const picture = { width, height };
  // A page that scrolled itself still has its picture taken from the top.
  const shift = { x: window.scrollX, y: window.scrollY };
  const out: ElementSnapshot[] = [];
  let bytes = 2;
  for (const { el } of mostProminent(onThePicture(picture, shift), MAX_ELEMENTS)) {
    const element = forMap(snapshot(el, `e${out.length + 1}`, [], false), shift);
    bytes += JSON.stringify(element).length + 1;
    if (bytes > MAX_ELEMENT_BYTES) break;
    out.push(element);
  }
  return out;
}
