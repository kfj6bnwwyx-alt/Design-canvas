// Text selected in an open document, quoted into the comment started there: a Markdown quote above where the person
// writes, theirs to edit or take out. No anchor is kept; the comment is still on the whole document.

import { clip } from './text.ts';

/** A quote is a reminder of the passage, not a copy of it, and goes into a GitHub address too (issueComment.ts). */
export const MAX_QUOTE = 600;

/** `@` at a word's start would ask Claude or tell a person, though the words are the document's (mentions.ts). */
const quiet = (line: string): string => line.replace(/(^|\s)@(?=\S)/gu, '$1\\@');

/** The selection as a Markdown quote ending in a blank line; empty when nothing but space is selected. */
export function quoteOf(selected: string): string {
  const lines = clip(selected.trim(), MAX_QUOTE)
    .split(/\r\n?|\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length ? `${lines.map((l) => `> ${quiet(l)}`).join('\n')}\n\n` : '';
}

/** The text selected inside `root`, whole: a selection that reaches outside it isn't the document's. */
export function selectedIn(root: Node | null, selection: Selection | null = window.getSelection()): string {
  if (!root || !selection || selection.isCollapsed) return '';
  const { anchorNode, focusNode } = selection;
  const inside = (n: Node | null) => !!n && root.contains(n);
  return inside(anchorNode) && inside(focusNode) ? selection.toString() : '';
}
