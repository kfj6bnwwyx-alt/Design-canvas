import { type DefaultTreeAdapterMap, serialize } from 'parse5';
import { parseSrcset, writeSrcset } from '../src/shared/srcset.ts';
import { baseHref } from './namedPaths.ts';
import { parsePage } from './parsePage.ts';
import { rewriteCss } from './publish/cssRefs.ts';
import { type Found, namedIn } from './publish/draftApp.ts';

// A draft is served from another place than the page it was drawn from, so an address the page wrote beside itself
// (`css/site.css`, `../img/a.png`) would be asked for beside the draft. Each is made a path from the root, worked out as
// the page works it out; the site's own `<base href>` goes with that done, so it moves nothing the draft's writer adds.

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type To = (address: string) => string | null;

/** Where someone goes from an element: followed and posted to like the looks are loaded. */
const WAYS_ON: Record<string, string[]> = {
  a: ['href'],
  area: ['href'],
  form: ['action'],
  button: ['formaction'],
  input: ['formaction'],
};

/** What a page asks for that isn't its look (`namedIn` has that), and would be asked for beside the draft too. */
const ALSO_ASKED: Record<string, string[]> = {
  video: ['src'],
  audio: ['src'],
  source: ['src'],
  track: ['src'],
  object: ['data'],
  embed: ['src'],
  script: ['src'],
};

/** Never moved: nothing, a full address or a place in this page. */
const NEVER = /^(?:$|[a-z][a-z0-9+.-]*:|#)/i;
/** Not beside the page either, unless the page's base is elsewhere. */
const FROM_ROOT = /^[/\\]/;

/** What `written` is to be instead, or null to leave it. */
function rootedFrom(base: URL, page: URL): To {
  return (written) => {
    const address = written.trim();
    const stays = NEVER.test(address) || (base.origin === page.origin && FROM_ROOT.test(address));
    const url = stays ? null : URL.parse(address, base);
    if (!url) return null;
    // Only a base elsewhere takes an address off the page's origin, and the base goes.
    if (url.origin !== page.origin) return url.href;
    const after = address.search(/[?#]/);
    // `//x` as a path would name a host.
    const path = url.pathname.startsWith('//') ? `/.${url.pathname}` : url.pathname;
    return path + (after < 0 ? '' : address.slice(after));
  };
}

/** Change an element's attributes that `to` has another value for; says whether any were. */
function changeAttributes(el: Element, names: string[], to: To): boolean {
  let changed = false;
  for (const attr of el.attrs.filter((a) => names.includes(a.name))) {
    const next = to(attr.value);
    if (next === null) continue;
    attr.value = next;
    changed = true;
  }
  return changed;
}

function changeSet(el: Element, to: To): boolean {
  const attr = el.attrs.find((a) => a.name === 'srcset');
  if (!attr) return false;
  const set = parseSrcset(attr.value);
  if (set.every((c) => to(c.url) === null)) return false;
  attr.value = writeSrcset(set.map((c) => ({ ...c, url: to(c.url) ?? c.url })));
  return true;
}

/** An unquoted `url()` ends at a bracket or a quote, which a folder's name may have. */
const asCss = (css: string, start: number, address: string) =>
  css[start - 1] !== '"' && css[start - 1] !== "'" && /[()']/.test(address) ? `"${address}"` : address;

function changeStyle(style: Found['styles'][number], to: To): boolean {
  const before = style.get();
  const after = rewriteCss(before, (ref) => {
    const next = to(ref.value);
    return next === null ? null : asCss(before, ref.start, next);
  });
  style.set(after);
  return after !== before;
}

/** An element's ways on and the other files it asks for; a base's address is taken off. */
function changeElement(el: Element, to: To): boolean {
  if (el.tagName === 'base') {
    const kept = el.attrs.filter((a) => a.name !== 'href');
    const had = kept.length < el.attrs.length;
    el.attrs = kept;
    return had;
  }
  const changed = changeAttributes(el, [...(WAYS_ON[el.tagName] ?? []), ...(ALSO_ASKED[el.tagName] ?? [])], to);
  // A set in a `<picture>` is done already, and a path from the root is left as it is.
  return el.tagName === 'source' ? changeSet(el, to) || changed : changed;
}

/** `changeElement` on every element under `node`. */
function changeRest(node: Node, to: To): boolean {
  let changed = 'attrs' in node && changeElement(node, to);
  const children = [...('childNodes' in node ? node.childNodes : []), ...('content' in node ? [node.content] : [])];
  for (const child of children) changed = changeRest(child, to) || changed;
  return changed;
}

/** `html`, the page at `page`, with its relative addresses made paths from the root; itself where there are none. */
export function rootedAddresses(html: string, page: URL): string {
  try {
    const doc = parsePage(html);
    const to = rootedFrom(new URL(baseHref(doc) ?? page, page), page);
    const { slots, sets, styles } = namedIn(doc);
    const changed = [
      ...slots.map(({ element, attr }) => changeAttributes(element, [attr], to)),
      ...sets.map((el) => changeSet(el, to)),
      ...styles.map((style) => changeStyle(style, to)),
      changeRest(doc, to),
    ];
    return changed.some(Boolean) ? serialize(doc) : html;
  } catch {
    return html; // Nested so deep that the parser runs out of stack.
  }
}
