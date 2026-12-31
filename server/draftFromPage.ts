// A draft made from what a screen shows now with one element replaced, so an option for an element doesn't have to
// send the whole page: the base is the page's last-seen snapshot (or another draft's file), the element swapped in is
// the person's, and the result is a draft like any other. Scripts in it never run: a draft is disarmed as it's served
// (`disarmedDraft`), whatever it was written with.

import { type DefaultTreeAdapterMap, parseFragment, serialize, defaultTreeAdapter as tree } from 'parse5';
import { SCROLL_MARK } from '../src/shared/snapshots.ts';
import { parsePage, parsePiece } from './parsePage.ts';
import { type Element, findAll, parseSelector } from './selectorMatch.ts';
import { withoutSourcePlaces } from './sourcePlaces.ts';

type ChildNode = DefaultTreeAdapterMap['childNode'];
type Document = DefaultTreeAdapterMap['document'];

/** What one swap may bring: a whole element, and some styles for it. */
export const MAX_ELEMENT_HTML = 200_000;
export const MAX_SWAP_CSS = 100_000;

export interface Swap {
  selector: string;
  elementHtml: string;
  css?: string;
  /** The rules of the page's fonts that nothing on it used, which what is swapped in may. */
  faces?: string;
  /** What the page is, said when the selector doesn't fit it. */
  where?: string;
}

const NONE = (selector: string, where: string) =>
  `The selector ${selector} matches nothing in ${where}. Use the selector of the element ` +
  'as the canvas names it (get_pending_edits, list_screens or the request show it), or send the whole page as html.';
const MANY = (selector: string, n: number, where: string) =>
  `The selector ${selector} matches ${n} elements in ${where}, and one is needed. ` +
  'Make it more exact, with an #id or :nth-of-type(n), or send the whole page as html.';

/** Where the element is in the page: found once, or why not. */
function target(doc: Document, selector: string, where: string): { el: Element } | { error: string } {
  const parsed = parseSelector(selector);
  if ('error' in parsed) return parsed;
  const found = findAll(doc, parsed.parts);
  if (found.length === 0) return { error: NONE(selector, where) };
  if (found.length > 1) return { error: MANY(selector, found.length, where) };
  return { el: found[0] };
}

function replaceWith(el: Element, html: string): void {
  const parent = el.parentNode;
  if (!parent) return;
  // Read in the place it goes, so a row's cells and a list's items stay what they are.
  const fragment = 'tagName' in parent ? parseFragment(parent, html, {}) : parsePiece(html);
  const at = parent.childNodes.indexOf(el);
  for (const node of fragment.childNodes as ChildNode[]) node.parentNode = parent;
  parent.childNodes.splice(at, 1, ...(fragment.childNodes as ChildNode[]));
  el.parentNode = null;
}

/** The mark that says where a snapshot was scrolled to has no business in a draft. */
function withoutScrollMark(node: ChildNode | Document): void {
  if (!('childNodes' in node)) return;
  node.childNodes = node.childNodes.filter(
    (c) => !('attrs' in c && c.attrs.some((a) => a.name === 'id' && a.value === SCROLL_MARK)),
  );
  for (const child of node.childNodes) withoutScrollMark(child);
}

function addStyles(doc: Document, css: string): void {
  const html = doc.childNodes.find((n): n is Element => 'tagName' in n && n.tagName === 'html');
  const head = html?.childNodes.find((n): n is Element => 'tagName' in n && n.tagName === 'head');
  if (!head) return;
  const style = tree.createElement('style', head.namespaceURI, []);
  tree.insertText(style, css);
  tree.appendChild(head, style);
}

/** `base` with the element `swap.selector` names replaced; or why that can't be done. */
export function swapElement(base: string, swap: Swap): { html: string } | { error: string } {
  // Text in a style can't end it, which is how markup would get out of it.
  if (swap.css && /<\/style/i.test(swap.css)) return { error: 'The css has </style> in it. Give only the rules.' };
  const doc = parsePage(base);
  const found = target(doc, swap.selector, swap.where ?? 'the saved copy of that page');
  if ('error' in found) return found;
  replaceWith(found.el, swap.elementHtml);
  withoutScrollMark(doc);
  // A draft's elements are written in the draft, not where the page's were.
  withoutSourcePlaces(doc);
  if (swap.faces) addStyles(doc, swap.faces);
  if (swap.css) addStyles(doc, swap.css);
  return { html: serialize(doc) };
}
