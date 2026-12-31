// An element's text and markup as the canvas records them: for an edit, a comment's anchor, a picture's map. They go on
// to Claude and into a published board, so what is marked private is in neither (src/shared/privacy.ts), nor what is
// typed in a field, nor a value named like a secret.

import { keptUnderMark, MASKED, maskText, openValue, valueLeftOut } from '../shared/privacy.ts';
import { SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { clip } from '../shared/text.ts';
import { typedText } from './pagePrivacy.ts';
import { holdsPrivate, markedPrivate, underPrivate } from './pagePrivate.ts';

const HTML_LIMIT = 600;
const MOST_TEXT = 80;
/** Their text is code or the browser's own, never the page's words. */
const CODE = new Set(['script', 'style', 'noscript', 'template']);
/** What `saidText` doesn't take as it stands, for telling an ordinary element at once. */
const TYPED = 'textarea,[contenteditable]:not([contenteditable="false" i]),[role="textbox"]';

export const normalize = (s: string): string => s.replace(/\s+/g, ' ').trim();

const parted = (el: Element) => holdsPrivate(el) || el.querySelector(TYPED) !== null;

/** The element's text, what is marked private in it as blocks and what is typed in it left out. Not normalized. */
export function saidText(el: Element, hidden = underPrivate(el)): string {
  if (typedText(el)) return '';
  if (hidden) return maskText(el.textContent ?? '');
  if (!parted(el)) return el.textContent ?? '';
  let out = '';
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) out += node.nodeValue ?? '';
    else if (node.nodeType === Node.ELEMENT_NODE) out += saidText(node as Element, markedPrivate(node as Element));
  }
  return out;
}

/** Whether `saidText` leaves out some of what the page shows of an element: marked in or around it, or typed. */
export const saysLess = (el: Element): boolean => underPrivate(el) || typedText(el) || parted(el);

/** The attributes of the element's copy: what is kept under a mark, or the page's own without its secrets. */
function writeAttributes(el: Element, copy: Element, hidden: boolean): void {
  const tag = el.localName;
  for (const { name, value } of Array.from(copy.attributes)) {
    const kept = hidden ? keptUnderMark(tag, name, value) : openValue(name, value);
    if (kept === null || name === SOURCE_ATTRIBUTE) copy.removeAttribute(name);
    else if (kept !== value) copy.setAttribute(name, kept);
  }
  if (hidden) copy.setAttribute(MASKED, '');
  else if (copy.hasAttribute('value') && valueLeftOut(tag, (name) => el.getAttribute(name)))
    copy.setAttribute('value', '');
}

function copyOf(el: Element, depth: number, hidden: boolean): Element {
  const copy = el.cloneNode(false) as Element;
  writeAttributes(el, copy, hidden);
  const tag = el.localName;
  if (tag === 'svg' || CODE.has(tag) || typedText(el)) return copy;
  if (depth >= 2 && el.children.length) {
    copy.textContent = '…';
    return copy;
  }
  for (const node of el.childNodes) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const child = node as Element;
      copy.append(copyOf(child, depth + 1, hidden || markedPrivate(child)));
    } else if (node.nodeType === Node.TEXT_NODE) {
      const text = clip(normalize(node.nodeValue ?? ''), MOST_TEXT);
      copy.append(hidden ? maskText(text) : text);
    }
  }
  return copy;
}

/** outerHTML with text clipped and children beyond the second level elided, and without the places `source` gives. */
export const trimmedHtml = (el: Element): string => clip(copyOf(el, -1, underPrivate(el)).outerHTML, HTML_LIMIT);
