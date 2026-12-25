import { type DefaultTreeAdapterMap, parse } from 'parse5';
import type { AskedPaths } from './askedPaths.ts';
import { cssRefs } from './publish/cssRefs.ts';
import { type Found, namedIn } from './publish/draftApp.ts';
import { parseSrcset } from './publish/srcset.ts';

// The paths a page of a site names for its look, read from the markup the canvas itself asked the site for, to draw over
// (`from_page`). A draft made of it may load them (askedPaths.ts): the site wrote them, not whoever wrote the draft.
// What its stylesheets name in turn isn't read.

/** The addresses as written: of its stylesheets, icons and pictures, and in its own styles. */
function written({ slots, sets, styles }: Found): string[] {
  const value = (el: Found['sets'][number], name: string) => el.attrs.find((a) => a.name === name)?.value ?? '';
  return [
    ...slots.map(({ element, attr, at }) => (at === undefined ? value(element, attr) : element.attrs[at].value)),
    ...sets.flatMap((el) => parseSrcset(value(el, 'srcset')).map((c) => c.url)),
    ...styles.flatMap((style) => cssRefs(style.get()).map((ref) => ref.value)),
  ];
}

type Node = DefaultTreeAdapterMap['node'];

/** The first `<base href>`, which the page's other addresses go from. */
function baseHref(node: Node): string | null {
  if (node.nodeName === 'base' && 'attrs' in node) return node.attrs.find((a) => a.name === 'href')?.value ?? null;
  for (const child of 'childNodes' in node ? node.childNodes : []) {
    const found = baseHref(child);
    if (found !== null) return found;
  }
  return null;
}

/** The paths on `page`'s own origin that its markup names, without queries. */
export function namedPaths(html: string, page: URL): string[] {
  try {
    const doc = parse(html);
    const base = new URL(baseHref(doc) ?? page, page);
    return written(namedIn(doc)).flatMap((address) => {
      const url = URL.parse(address, base);
      return address && url?.origin === page.origin ? [url.pathname] : [];
    });
  } catch {
    return []; // Nested so deep that the parser runs out of stack.
  }
}

/** Keeps what a page read from the site names. Given the site's own markup, never a draft's. */
export const learnNamed = (asked: AskedPaths) => (html: string, page: URL) => {
  for (const path of namedPaths(html, page)) asked.add(path);
};
