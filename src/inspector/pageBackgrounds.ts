// The CSS background images a last-seen snapshot carries (SPEC.md, "Last-seen snapshots"): those actually painted, found
// from the computed `background-image` of the elements kept in the snapshot and of their `::before` and `::after`. The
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

/** The http(s) addresses in a computed `background-image`, `none` and gradients having none. */
export function backgroundAddresses(value: string): string[] {
  return cssUrls(value)
    .map((u) => u.url)
    .filter((url) => /^https?:/i.test(url));
}

/** Whether the element takes room on the page, so what it paints is seen. */
const painted = (el: Element) => el.getClientRects().length > 0;

function addressesOf(el: Element, view: Window): string[] {
  const out: string[] = [];
  for (const pseudo of PSEUDOS) out.push(...backgroundAddresses(view.getComputedStyle(el, pseudo).backgroundImage));
  return out;
}

/**
 * The addresses of the background images painted in `doc` and its open shadow roots, in view first and then down the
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
