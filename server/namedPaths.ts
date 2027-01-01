import type { DefaultTreeAdapterMap } from 'parse5';
import { parseSrcset } from '../src/shared/srcset.ts';
import type { AskedPaths } from './askedPaths.ts';
import { parsePage } from './parsePage.ts';
import { cssRefs } from './publish/cssRefs.ts';
import { type Found, namedIn } from './publish/draftApp.ts';
import { sheetPaths } from './sheetPaths.ts';

// The paths a page of a site names for its look, read from the markup the canvas itself asked the site for, to draw over
// (`from_page`), and by the stylesheets it names (sheetPaths.ts). A draft made of it may load them (askedPaths.ts): the
// site wrote them, not whoever wrote the draft.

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
export function baseHref(node: Node): string | null {
  if (node.nodeName === 'base' && 'attrs' in node) return node.attrs.find((a) => a.name === 'href')?.value ?? null;
  for (const child of 'childNodes' in node ? node.childNodes : []) {
    const found = baseHref(child);
    if (found !== null) return found;
  }
  return null;
}

/** The page's stylesheets: the ones it links, and what its own styles import. */
function sheetAddresses({ slots, styles }: Found): string[] {
  const linked = slots.filter((slot) => slot.want === 'css');
  return [
    ...linked.map(({ element, attr }) => element.attrs.find((a) => a.name === attr)?.value ?? ''),
    ...styles.flatMap((style) => cssRefs(style.get()).flatMap((ref) => (ref.kind === 'import' ? [ref.value] : []))),
  ];
}

interface Named {
  /** The paths on `page`'s own origin that its markup names, without queries. */
  paths: string[];
  /** Its stylesheets on that origin, to be read for what they name. */
  sheets: URL[];
}

export function readNamed(html: string, page: URL): Named {
  try {
    const doc = parsePage(html);
    const base = new URL(baseHref(doc) ?? page, page);
    const found = namedIn(doc);
    const here = (addresses: string[]) =>
      addresses.flatMap((address) => {
        const url = URL.parse(address, base);
        return address && url?.origin === page.origin ? [url] : [];
      });
    return { paths: here(written(found)).map((url) => url.pathname), sheets: here(sheetAddresses(found)) };
  } catch {
    return { paths: [], sheets: [] }; // Nested so deep that the parser runs out of stack.
  }
}

export const namedPaths = (html: string, page: URL): string[] => readNamed(html, page).paths;

/**
 * Keeps what a page read from the site names, and what its stylesheets do. Given the site's own markup, never a
 * draft's. `headers` are sent for the stylesheets as they were for the page. Resolves to what couldn't be read of
 * them, to be said with the draft.
 */
export const learnNamed = (asked: AskedPaths, headers?: Record<string, string>) => async (html: string, page: URL) => {
  const { paths, sheets } = readNamed(html, page);
  for (const path of paths) asked.add(path);
  const named = await sheetPaths(page, sheets, { headers });
  for (const path of named.paths) asked.add(path);
  return named.note;
};
