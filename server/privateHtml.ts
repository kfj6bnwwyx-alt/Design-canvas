// What is marked private in a page's markup, on the server (the rule itself is src/shared/privacy.ts): checking that a
// last-seen snapshot was written without it, taking it out of a draft that is published, and out of an element's
// markup recorded before the page marked it, before anyone else is given it.

import { type DefaultTreeAdapterMap, html as html5, parse, parseFragment, serialize } from 'parse5';
import type { Edit } from '../src/shared/edit.ts';
import {
  hasPrivateMark,
  isMasked,
  keptUnderMark,
  MASKED,
  MASKED_CSS,
  maskText,
  openValue,
  saysPrivate,
  valueLeftOut,
} from '../src/shared/privacy.ts';
import { SCROLL_MARK } from '../src/shared/snapshots.ts';
import { withStyle } from './publish/draftStyle.ts';
import { type Element, findAll, parseSelector } from './selectorMatch.ts';

type Node = DefaultTreeAdapterMap['node'];

const isElement = (node: Node): node is Element => 'attrs' in node;
const isText = (node: Node): node is DefaultTreeAdapterMap['textNode'] => node.nodeName === '#text' && 'value' in node;
const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
const has = (el: Element, name: string) => attr(el, name) !== undefined;

/** What is in a node, a template's content too (an open shadow root is written as one). */
function inside(node: Node): Node[] {
  const children: Node[] = 'childNodes' in node ? [...node.childNodes] : [];
  return 'content' in node ? [...children, node.content] : children;
}

/** The elements the project's selectors name, of those selectors that can be read here (`parseSelector`). */
function named(root: Node, selectors: readonly string[]): Set<Element> {
  const found = new Set<Element>();
  for (const selector of selectors) {
    const read = parseSelector(selector);
    if ('parts' in read) for (const el of findAll(root, read.parts)) found.add(el);
  }
  return found;
}

/* ------------------------------------------------------------------ checking a snapshot */

/** What the canvas puts in a page itself: the mark of where it was scrolled to, and its own stylesheets. */
const isOwn = (el: Element): boolean =>
  attr(el, 'id') === SCROLL_MARK ||
  (el.tagName === 'style' && el.attrs.some((a) => a.name.startsWith('data-canvas-'))) ||
  (el.tagName === 'meta' && has(el, 'charset'));

const keepsLittle = (el: Element): boolean =>
  el.attrs.every(({ name, value }) => keptUnderMark(el.tagName, name, value) === value);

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

/** What a page with nothing marked in it has none of: the parser is only asked about the others. */
const MAY_BE_MARKED = /data-(canvas-(private|masked)|private|sl|hj-suppress|rrweb)|ph-no-capture|fs-|sentry-|rr-block/i;

/**
 * Whether a snapshot was written leaving out what its page marks private, and what the project names in selectors that
 * can be read here: by its attributes and its text, not by what whoever sent it says.
 */
export function leavesOutPrivate(html: string, selectors: readonly string[]): boolean {
  if (!selectors.length && !MAY_BE_MARKED.test(html)) return true;
  try {
    const doc = parse(html);
    return allMasked(doc, named(doc, selectors));
  } catch {
    return false; // Too deep to be looked through, so it isn't known to.
  }
}

/* ------------------------------------------------------------------ taking it out */

/** Drawn with what is in them, or read as text a browser doesn't show: neither is kept under a mark. */
const EMPTIED = new Set(['svg', 'math', 'style', 'script', 'noscript', 'template']);

function maskNode(node: Node): void {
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

/**
 * Take what is marked private in a page out of it, and what the project's selectors name (those that can be read here).
 * How many marked elements there were, one in another not counted.
 */
export function maskTree(root: Node, selectors: readonly string[] = []): number {
  const selected = named(root, selectors);
  const visit = (node: Node): number => {
    if (!isElement(node) || !(hasPrivateMark(node.attrs) || selected.has(node)))
      return inside(node).reduce((sum, child) => sum + visit(child), 0);
    maskNode(node);
    node.attrs = [...node.attrs.filter((a) => a.name !== MASKED), { name: MASKED, value: '' }];
    return 1;
  };
  return visit(root);
}

/** A page's HTML with what is private in it taken out, and how many parts that was; as it was where there are none. */
export function maskedPage(html: string, selectors: readonly string[]): { html: string; masked: number } {
  if (!selectors.length && !MAY_BE_MARKED.test(html)) return { html, masked: 0 };
  const doc = parse(html);
  const masked = maskTree(doc, selectors);
  return masked ? { html: withStyle(serialize(doc), MASKED_CSS), masked } : { html, masked };
}

const TYPED = (el: Element) =>
  el.tagName === 'textarea' ||
  attr(el, 'role') === 'textbox' ||
  (has(el, 'contenteditable') && attr(el, 'contenteditable')?.toLowerCase() !== 'false');

/** An unmarked element's secrets and what is typed in its fields, taken out. */
function withoutSecrets(node: Node): void {
  if (isElement(node) && !has(node, MASKED)) {
    const field = valueLeftOut(node.tagName, (name) => attr(node, name));
    node.attrs = node.attrs.map((a) => ({
      ...a,
      value: field && a.name === 'value' ? '' : openValue(a.name, a.value),
    }));
    if (TYPED(node)) node.childNodes = [];
  }
  for (const child of inside(node)) withoutSecrets(child);
}

/**
 * An element's markup as others are given it: what the inspector writes already (src/inspector/elementMarkup.ts), so
 * that comes back as it is, and what was recorded before it did, or before the page marked the element, is taken down.
 */
export function quietHtml(html: string): string {
  if (!html) return html;
  const root = parseFragment(html);
  const before = serialize(root);
  maskTree(root);
  withoutSecrets(root);
  const after = serialize(root);
  return after === before ? html : after;
}

/** An element as it was recorded, its text and markup as others are given them. */
export function quietElement<T extends { text: string; html: string }>(el: T): T {
  const html = quietHtml(el.html);
  // Its markup is what says whether the text is of something marked, or has something marked in it.
  const less = html !== el.html || saysPrivate(html);
  if (!less || isMasked(el.text)) return html === el.html ? el : { ...el, html };
  return { ...el, html, text: quietText(html, el.text) };
}

/** The text as the markup now has it: all of it in blocks for a marked element, else what its markup still says. */
function quietText(html: string, text: string): string {
  if (saysPrivate(html)) return maskText(text);
  const said = (node: Node): string => (isText(node) ? node.value : inside(node).map(said).join(''));
  const root = parseFragment(html);
  const first = inside(root).find(isElement);
  const typed = !!first && first.namespaceURI === html5.NS.HTML && TYPED(first);
  return typed ? '' : said(root).includes('█') ? said(root).replace(/\s+/g, ' ').trim() : text;
}

/** Whether something in an element was left out for being private. */
export const isPrivate = (el: { text?: string; html?: string } | undefined): boolean =>
  !!el && (!!el.html?.includes(MASKED) || !!el.text?.includes('█'));

/** An edit as Claude is given it. */
export const quietEdit = (e: Edit): Edit => (e.element ? ({ ...e, element: quietElement(e.element) } as Edit) : e);
