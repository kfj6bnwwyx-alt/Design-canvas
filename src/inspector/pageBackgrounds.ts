// The CSS pictures a last-seen snapshot carries (SPEC.md, "Last-seen snapshots"): the background, mask, border, list and
// `content` images actually painted, found from the computed styles of the elements kept in the snapshot and of their
// `::before` and `::after`. The
// computed value has each address made whole against the stylesheet it came from, so an address is never taken against
// the page. They are fetched and shared out with the pictures (pageImages.ts) and written in where a stylesheet or a
// `style` attribute names them (pageSheets.ts), one copy for each address.

import { cssUrls } from './cssUrls.ts';
import { openRootsIn } from './openRoots.ts';
import { viewOrder } from './pageImages.ts';

/** The most elements looked at, and the most time spent looking. */
const MOST_ELEMENTS = 12_000;
const MOST_TIME = 250;
/** How many addresses are asked after. */
const MOST_ADDRESSES = 100;

const PSEUDOS = [null, '::before', '::after'] as const;

/** The properties that show a picture of their own, but for the background, by which an address may name part of a file. */
const PICTURED = ['mask-image', 'border-image-source', 'list-style-image', 'content'] as const;

/** The http(s) addresses in a computed `background-image`, `none` and gradients having none. */
export function backgroundAddresses(value: string): string[] {
  return cssUrls(value)
    .map((u) => u.url)
    .filter((url) => /^https?:/i.test(url));
}

/** Whether the element takes room on the page, so what it paints is seen. */
const painted = (el: Element) => el.getClientRects().length > 0;

/**
 * The addresses of the pictures a computed style shows. One of a mask, border, list or `content` with a `#fragment`
 * points into an svg file (a `<mask>` in it), which a copy as a picture isn't, so it stays as it is.
 */
export function pictureAddresses(style: Pick<CSSStyleDeclaration, 'getPropertyValue'>): string[] {
  const others = PICTURED.flatMap((prop) => backgroundAddresses(style.getPropertyValue(prop)));
  return [
    ...backgroundAddresses(style.getPropertyValue('background-image')),
    ...others.filter((url) => !url.includes('#')),
  ];
}

const addressesOf = (el: Element, view: Window): string[] =>
  PSEUDOS.flatMap((pseudo) => pictureAddresses(view.getComputedStyle(el, pseudo)));

/**
 * The addresses of the CSS pictures painted in `doc` and its open shadow roots, in view first and then down the
 * page, each once. `skip` is the canvas's own nodes.
 */
export function backgroundUrls(
  doc: Document,
  skip?: (el: Element) => boolean,
  now = () => performance.now(),
): string[] {
  const view = doc.defaultView;
  if (!view) return [];
  const roots: ParentNode[] = [doc, ...openRootsIn(doc.documentElement)];
  const found = new Map<Element, string[]>();
  const stop = now() + MOST_TIME;
  let looked = 0;
  for (const root of roots) {
    for (const el of root.querySelectorAll('*')) {
      if (++looked > MOST_ELEMENTS || now() > stop) return ordered(found, view);
      if (skip?.(el) || !painted(el)) continue;
      const urls = addressesOf(el, view);
      if (urls.length) found.set(el, urls);
    }
  }
  return ordered(found, view);
}

function ordered(found: Map<Element, string[]>, view: Window): string[] {
  const urls = new Set<string>();
  for (const el of viewOrder([...found.keys()], view.innerHeight)) for (const url of found.get(el) ?? []) urls.add(url);
  return [...urls].slice(0, MOST_ADDRESSES);
}
