// Documents on a published board: what a card shows of one, and what the reader shows. Where cards sit, for the lines
// that end at them and for fitting the board, is the shell's own code (shapes.ts, boardLayout.ts), which knows them.

import { parseDoc } from '../shared/docs.ts';
import type { PublishedDoc } from '../shared/published.ts';

/** As much of a document's text as a card renders; the rest would be clipped anyway. */
export const PREVIEW_CHARS = 1200;
export const NOT_PUBLISHED = 'This document wasn’t published.';

/** The first heading, if the body starts with one that says the title again. */
const LEADING_HEADING = /^\s*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/;

/** The body without a first heading that only repeats the title, which the card and the reader show already. */
function bodyAfterTitle(title: string, body: string): string {
  const heading = LEADING_HEADING.exec(body);
  return heading && heading[1].trim() === title.trim() ? body.slice(heading[0].length) : body;
}

/** What a document reads as: its title, and the Markdown under it. */
export function docParts(doc: PublishedDoc): { title: string; body: string } {
  return { title: doc.title, body: bodyAfterTitle(doc.title, parseDoc(doc.text).body) };
}

/** The start of a document's body for its card, cut at a line so a word or a line of a table isn't split. */
export function docPreview(doc: PublishedDoc, max = PREVIEW_CHARS): string {
  const { body } = docParts(doc);
  if (body.length <= max) return body;
  const cut = body.lastIndexOf('\n', max);
  return body.slice(0, cut > 0 ? cut : max);
}
