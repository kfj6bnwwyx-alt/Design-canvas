// An element as it's remembered across page loads: what a comment's pin and a line's end on an element both record
// (docs/plan-comments.md "Anchors, not ids").

import { isObject, str } from './guards.ts';
import { isPath } from './paths.ts';
import { parseRecordedUnder, type RecordedUnder } from './privateSelectors.ts';

export interface ElementRef extends RecordedUnder {
  /** The page it's on. */
  page: string;
  selector: string;
  /** Its text, which confirms it's the same element when the page has changed. */
  text: string;
  /** Its trimmed outerHTML: the opening tag gives its tag and classes. */
  html: string;
}

export const MAX_SELECTOR = 2000;
const MAX_ELEMENT_TEXT = 10_000;

/** An element from untrusted JSON, with only its known fields; null when it isn't one. */
export function parseElementRef(v: unknown): ElementRef | null {
  if (!isObject(v) || !isPath(v.page)) return null;
  if (!str(v.selector, MAX_SELECTOR) || !v.selector) return null;
  if (!str(v.text, MAX_ELEMENT_TEXT) || !str(v.html, MAX_ELEMENT_TEXT)) return null;
  return { page: v.page, selector: v.selector, text: v.text, html: v.html, ...parseRecordedUnder(v) };
}
