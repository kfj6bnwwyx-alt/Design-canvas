// A comment's element described again, once `.canvas/private.json` names more than it was recorded under: Claude is
// given such a record as blocks (server/privateElement.ts), and a comment, unlike an edit, is never changed by hand. So
// opening its thread while its page is live describes it anew (src/shell/describeAgain.ts asks, the server decides
// here). Nothing new is said by it: the words are the ones stored, or blocks in place of some of them.

import { type CommentAnchor, cameFromIssue, type Thread } from './comment.ts';
import { draftSlug } from './drafts.ts';
import type { ElementRef } from './elementRef.ts';
import { samePage } from './paths.ts';
import { recordedUnderMark } from './privacy.ts';
import { coversPrivate } from './privateSelectors.ts';

type ElementAnchor = Extract<CommentAnchor, { kind: 'element' }>;

/**
 * The anchor of a thread that may be described again: on an element of a page of the app, recorded leaving out less than
 * `wanted`. Not a draft's, which is a copy, nor one pulled from an issue, whose words are outside text.
 */
function olderAnchor(t: Thread, wanted: readonly string[]): ElementAnchor | null {
  const a = t.anchor;
  if (a.kind !== 'element' || cameFromIssue(t) || draftSlug(a.page) !== null) return null;
  return coversPrivate(a.leftOut, wanted) ? null : a;
}

export const isUnderOlderList = (t: Thread, wanted: readonly string[]): boolean => olderAnchor(t, wanted) !== null;

const tagOf = (html: string) => /^<([a-z][\w-]*)/i.exec(html)?.[1]?.toLowerCase();

/** Whether `now` says what `was` did, but for characters turned to blocks. */
const onlyHides = (was: string, now: string): boolean =>
  was.length === now.length && [...now.split('')].every((c, i) => c === '█' || c === was[i]);

/** Whether `now` is the element `was` recorded, as a page that leaves out all of `wanted` says it. */
const isSameElement = (was: ElementAnchor, now: ElementRef, wanted: readonly string[]): boolean =>
  coversPrivate(now.leftOut, wanted) &&
  samePage(now.page, was.page) &&
  tagOf(now.html) === tagOf(was.html) &&
  onlyHides(was.text, now.text);

/**
 * The anchor as `element` describes it, or null to leave the thread as it is: it isn't under an older list, what is
 * given isn't the same element or doesn't vouch for the list, or the element is private itself, which stays blocks.
 * What it left out is `wanted`, the list as the server has it, never the page's word.
 */
export function describedAnew(t: Thread, element: ElementRef, wanted: readonly string[]): ElementAnchor | null {
  const was = olderAnchor(t, wanted);
  if (!was || !isSameElement(was, element, wanted) || recordedUnderMark(element)) return null;
  const { selector, text, html } = element;
  return { ...was, selector, text, html, leftOut: [...wanted] };
}
