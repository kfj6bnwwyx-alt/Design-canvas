// What is marked private in a page's markup, on the server (the rule itself is src/shared/privacy.ts): checking that a
// last-seen snapshot was written without it, taking it out of a draft that is published, and out of an element's
// markup recorded before the page marked it, before anyone else is given it.

import { type DefaultTreeAdapterMap, serialize } from 'parse5';
import {
  hasPrivateMark,
  keptUnderMark,
  MASKED,
  MASKED_CSS,
  maskText,
  openAttributes,
  PRIVATE_MARKS,
} from '../src/shared/privacy.ts';
import { SCROLL_MARK } from '../src/shared/snapshots.ts';
import { parsePage } from './parsePage.ts';
import { selectedIn } from './privateSelect.ts';
import { withStyle } from './publish/draftStyle.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export const isElement = (node: Node): node is Element => 'attrs' in node;
export const isText = (node: Node): node is DefaultTreeAdapterMap['textNode'] =>
  node.nodeName === '#text' && 'value' in node;
const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
const has = (el: Element, name: string) => attr(el, name) !== undefined;

/** What is in a node, a template's content too (an open shadow root is written as one). */
export function inside(node: Node): Node[] {
  const children: Node[] = 'childNodes' in node ? [...node.childNodes] : [];
  return 'content' in node ? [...children, node.content] : children;
}

/* ------------------------------------------------------------------ checking a snapshot */

/** What the canvas puts in a page itself: the mark of where it was scrolled to, and its own stylesheets. */
const isOwn = (el: Element): boolean =>
  attr(el, 'id') === SCROLL_MARK ||
  (el.tagName === 'style' && el.attrs.some((a) => a.name.startsWith('data-canvas-'))) ||
  (el.tagName === 'meta' && has(el, 'charset'));

/** An open shadow root as a snapshot writes one: what is in it is looked at as the rest is. */
const isOpenRoot = (el: Element): boolean =>
  el.tagName === 'template' && el.attrs.length === 1 && attr(el, 'shadowrootmode') === 'open';

const keepsLittle = (el: Element): boolean =>
  isOpenRoot(el) || el.attrs.every(({ name, value }) => keptUnderMark(el.tagName, name, value) === value);

/** Whether everything under a masked element was taken down to what it may keep. */
function isQuiet(node: Node, inHead: boolean): boolean {
  if (isText(node)) return maskText(node.value) === node.value;
  if (isElement(node)) {
    if (isOwn(node) || (inHead && node.tagName === 'style')) return true;
    if (!keepsLittle(node)) return false;
  }
  return inside(node).every((child) => isQuiet(child, inHead || node.nodeName === 'head'));
}

function allMasked(node: Node, selected: Set<Element>): boolean {
  if (isElement(node)) {
    if (has(node, MASKED)) return isQuiet(node, false);
    if (hasPrivateMark(node.attrs) || selected.has(node)) return false;
  }
  return inside(node).every((child) => allMasked(child, selected));
}

/** What a page with nothing marked in it has none of, each mark's attribute or class: the parser is only asked about the others. */
const MAY_BE_MARKED = new RegExp(
  [MASKED, ...PRIVATE_MARKS.map((m) => m.replace(/^[.[]|[=\]].*$/g, ''))].join('|'),
  'i',
);

/**
 * Whether a snapshot was written leaving out what its page marks private, and what the project's selectors name:
 * by its attributes and its text, not by what whoever sent it says.
 */
export function leavesOutPrivate(html: string, selectors: readonly string[]): boolean {
  if (!selectors.length && !MAY_BE_MARKED.test(html)) return true;
  try {
    const doc = parsePage(html);
    return allMasked(doc, selectedIn(doc, selectors));
  } catch {
    return false; // Too deep to be looked through, so it isn't known to.
  }
}

/* ------------------------------------------------------------------ taking it out */

/** Drawn with what is in them, or read as text a browser doesn't show: neither is kept under a mark. */
const EMPTIED = new Set(['svg', 'math', 'style', 'script', 'noscript', 'template']);

export function maskNode(node: Node): void {
  if (isText(node)) node.value = maskText(node.value);
  if (!isElement(node)) {
    if ('data' in node) node.data = '';
    if ('childNodes' in node) for (const child of node.childNodes) maskNode(child);
    return;
  }
  node.attrs = node.attrs.flatMap(({ name, value }) => {
    const kept = keptUnderMark(node.tagName, name, value);
    return kept === null ? [] : [{ name, value: kept }];
  });
  if (EMPTIED.has(node.tagName)) node.childNodes = [];
  if ('content' in node) (node.content as DefaultTreeAdapterMap['documentFragment']).childNodes = [];
  for (const child of node.childNodes) maskNode(child);
}

/** An element taken down to what it may keep, all that is in it too, and marked as such. */
export function maskWhole(el: Element): void {
  maskNode(el);
  el.attrs = [...el.attrs.filter((a) => a.name !== MASKED), { name: MASKED, value: '' }];
}

/**
 * Take what is marked private in a page out of it, and what the project's selectors name.
 * How many marked elements there were, one in another not counted.
 */
export function maskTree(root: Node, selectors: readonly string[] = []): number {
  const selected = selectedIn(root, selectors);
  const visit = (node: Node): number => {
    if (!isElement(node) || !(hasPrivateMark(node.attrs) || selected.has(node)))
      return inside(node).reduce((sum, child) => sum + visit(child), 0);
    maskWhole(node);
    return 1;
  };
  return visit(root);
}

export const typedIn = (el: Element) =>
  el.tagName === 'textarea' ||
  attr(el, 'role') === 'textbox' ||
  (has(el, 'contenteditable') && attr(el, 'contenteditable')?.toLowerCase() !== 'false');

/** An unmarked element's secrets and what is typed in its fields, taken out. */
export function withoutSecrets(node: Node, alone = false): void {
  if (isElement(node) && !has(node, MASKED)) {
    node.attrs = openAttributes(node.tagName, node.attrs, '', alone);
    if (typedIn(node)) node.childNodes = [];
  }
  for (const child of inside(node)) withoutSecrets(child, alone);
}

/**
 * A page's HTML with what is private in it, what is in its fields and what is named like a secret taken out, and how
 * many marked parts that was; as it was, to the letter, where there is nothing to take. Throws for a selector that
 * can't be followed, naming it.
 */
export function maskedPage(html: string, selectors: readonly string[]): { html: string; masked: number } {
  const doc = parsePage(html);
  const before = serialize(doc);
  const masked = maskTree(doc, selectors);
  withoutSecrets(doc);
  const after = serialize(doc);
  if (after === before) return { html, masked };
  return { html: masked ? withStyle(after, MASKED_CSS) : after, masked };
}

/** A page's HTML with none of its scripts: a draft runs none, and they hold what the page was given of a person. */
export function withoutScripts(html: string): string {
  const doc = parsePage(html);
  const take = (node: Node): number => {
    const own = 'childNodes' in node ? node.childNodes : [];
    const kept = own.filter((c) => c.nodeName !== 'script');
    if ('childNodes' in node && kept.length < own.length) node.childNodes = kept;
    return own.length - kept.length + inside(node).reduce((sum, child) => sum + take(child), 0);
  };
  return take(doc) ? serialize(doc) : html;
}
