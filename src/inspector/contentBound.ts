// A size the content of a flex item is at least no smaller than, which is what a minimum of `auto` comes to at most.
// Read only for an item of text and inline boxes: the longest word is no wider than the text is drawn, however it is
// wrapped now. Anything else (a child box, a picture, a control, a pseudo-element) gives no bound.

import type { Axis } from './percentLengths.ts';

const get = (el: Element, prop: string): string => getComputedStyle(el).getPropertyValue(prop).trim();

/** Elements whose smallest size is their own and not their text's. */
const OWN_SIZE = new Set(
  'img video audio canvas iframe svg object embed input textarea select button meter progress'.split(' '),
);

const hasPseudo = (el: Element): boolean =>
  ['::before', '::after'].some(
    (p) => !['none', 'normal', ''].includes(getComputedStyle(el, p).getPropertyValue('content')),
  );

/** An element inside the item that adds nothing but its text's boxes. */
const isPlainInline = (el: Element): boolean =>
  get(el, 'display') === 'inline' &&
  !OWN_SIZE.has(el.localName) &&
  !hasPseudo(el) &&
  ['margin-left', 'margin-right'].every((side) => Number.parseFloat(get(el, side)) === 0);

const isTextOnly = (el: Element): boolean =>
  !OWN_SIZE.has(el.localName) && !el.shadowRoot && !hasPseudo(el) && [...el.querySelectorAll('*')].every(isPlainInline);

/** How far the item's text reaches along the axis, or null when it can't be read. */
function textExtent(el: Element, axis: Axis): number | null {
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()];
  if (!rects.length) return 0;
  const [from, to] = axis === 'width' ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  return Math.max(...rects.map((r) => r[to])) - Math.min(...rects.map((r) => r[from]));
}

/** An upper bound on the item's content size along the axis, as drawn at its own scale; null when there is none. */
export function contentBound(el: Element, axis: Axis): number | null {
  if (!isTextOnly(el)) return null;
  const html = el as HTMLElement;
  if (Math.abs(el.getBoundingClientRect().width - html.offsetWidth) >= 1) return null;
  return textExtent(el, axis);
}
