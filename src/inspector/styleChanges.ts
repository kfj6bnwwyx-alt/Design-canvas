// Whether the page's own stylesheets changed, counted: a `<style>` or `<link rel=stylesheet>` added, removed or
// changed, and `adoptedStyleSheets` replaced. A hot update that swaps a stylesheet says no new hello, so verification
// (reloadForCheck.ts) needs this to tell a page that took an update from one that took nothing. One observer on the
// head, which sees nothing of the page's other changes; the canvas's own sheets are never counted (`markOwnSheet`).
// What it can't see: a sheet changed in place with `replaceSync` or `insertRule`, a shadow root's adopted sheets, and a
// `<style>` the page keeps in its body.

import { isOwnSheet } from './embedShield.ts';

const WATCHED_ATTRIBUTES = ['href', 'rel', 'media', 'disabled', 'type'];

const isSheetLink = (node: Node): boolean =>
  node instanceof Element &&
  node.localName === 'link' &&
  /(^|\s)stylesheet(\s|$)/i.test(node.getAttribute('rel') ?? '');
const isStyle = (node: Node): boolean => node instanceof Element && node.localName === 'style';
const isOurs = (node: Node): boolean => node instanceof Element && node.localName.startsWith('canvas-inspector');

/** Whether a node that came or went in the head is a stylesheet, or holds one. */
function holdsSheet(node: Node): boolean {
  if (isOurs(node)) return false;
  if (isStyle(node) || isSheetLink(node)) return true;
  return node instanceof Element && node.querySelector('style, link') !== null;
}

/** Whether a record is the page's own stylesheets changing. */
function touchesStyles(record: MutationRecord): boolean {
  const target = record.target;
  if (record.type === 'attributes') return isSheetLink(target) || (isStyle(target) && !isOurs(target));
  if (record.type === 'characterData') return !!target.parentElement && isStyle(target.parentElement);
  if (isStyle(target)) return true;
  return [...record.addedNodes, ...record.removedNodes].some(holdsSheet);
}

const pageSheets = (doc: Document): CSSStyleSheet[] =>
  Array.from(doc.adoptedStyleSheets ?? []).filter((s) => !isOwnSheet(s));
const same = (a: readonly CSSStyleSheet[], b: readonly CSSStyleSheet[]) =>
  a.length === b.length && a.every((s, i) => s === b[i]);

export class StyleChanges {
  private count = 0;
  private observer: MutationObserver | null = null;
  private adopted: CSSStyleSheet[] = [];

  constructor(
    private readonly doc: Document,
    private readonly onChange: (count: number) => void,
  ) {}

  start(): void {
    if (this.observer) return;
    this.adopted = pageSheets(this.doc);
    const root = this.doc.head ?? this.doc.documentElement;
    this.observer = new MutationObserver((records) => {
      if (records.some(touchesStyles)) this.bump();
    });
    this.observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: WATCHED_ATTRIBUTES,
    });
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  /** How many times the page's styles have changed, having looked at `adoptedStyleSheets`, which nothing announces. */
  check(): number {
    const now = pageSheets(this.doc);
    if (!same(now, this.adopted)) {
      this.adopted = now;
      this.bump();
    }
    return this.count;
  }

  private bump(): void {
    this.count += 1;
    this.onChange(this.count);
  }
}
