// Characters Markdown can't keep or show, taken out of text as it comes into the editor: NUL (which Markdown reads as
// U+FFFD), the control characters other than tab and line end (C0, DEL, C1), a carriage return (a file holding one is
// edited as Markdown), and a byte-order mark (which the parser drops at the start of a text). A form feed, a vertical
// tab and a line or paragraph separator become a space: a text block is one run of text, and a line break in it is a
// node of its own.

import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, type Transaction } from '@tiptap/pm/state';

// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it finds
const STRAY = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ufeff\u2028\u2029]/;
const STRAYS = new RegExp(STRAY.source, 'g');
/** What becomes a space: a vertical tab, a form feed, a line separator, a paragraph separator. */
const SPACES = [0xb, 0xc, 0x2028, 0x2029].map((c) => String.fromCharCode(c));

/** Whether the text has a character Markdown can't keep or show. */
export const hasStray = (text: string): boolean => STRAY.test(text);

/** The text without what Markdown can't keep or show; a form feed, a vertical tab or a separator made a space. */
export const cleanText = (text: string): string => text.replace(STRAYS, (c) => (SPACES.includes(c) ? ' ' : ''));

/** The text nodes between two positions that hold a stray character, from last to first. */
function strayTexts(doc: PmNode, from: number, to: number): { pos: number; node: PmNode }[] {
  const found: { pos: number; node: PmNode }[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isText && hasStray(node.text ?? '')) found.push({ pos, node });
  });
  return found.reverse();
}

/** A transaction that cleans the text between two positions, or null if it's clean. */
function cleanBetween(state: EditorState, from: number, to: number): Transaction | null {
  const texts = strayTexts(state.doc, from, to);
  if (!texts.length) return null;
  const tr = state.tr;
  for (const { pos, node } of texts) {
    const clean = cleanText(node.text ?? '');
    if (clean) tr.replaceWith(pos, pos + node.nodeSize, state.schema.text(clean, node.marks));
    else tr.delete(pos, pos + node.nodeSize);
  }
  return tr;
}

/** A transaction that cleans the whole document, or null if it's clean: for a document opened in the editor. */
export const cleanDocument = (state: EditorState): Transaction | null => cleanBetween(state, 0, state.doc.content.size);

/** Where the transactions changed the document, as one range in the document they left. */
function changedRange(trs: readonly Transaction[], doc: PmNode): { from: number; to: number } | null {
  let from = Number.POSITIVE_INFINITY;
  let to = Number.NEGATIVE_INFINITY;
  for (const [i, tr] of trs.entries()) {
    const after = trs.slice(i + 1);
    tr.mapping.maps.forEach((map, j) => {
      map.forEach((_a, _b, start, end) => {
        // Where this step put it, carried through the rest of this transaction's steps and the later transactions'.
        let s = tr.mapping.slice(j + 1).map(start, -1);
        let e = tr.mapping.slice(j + 1).map(end, 1);
        for (const later of after) {
          s = later.mapping.map(s, -1);
          e = later.mapping.map(e, 1);
        }
        from = Math.min(from, s);
        to = Math.max(to, e);
      });
    });
  }
  if (from > to) return null;
  return { from: Math.max(0, from), to: Math.min(doc.content.size, to) };
}

/**
 * Text cleaned as it comes in, whatever brings it (`cleanText`): pasted or dropped text and HTML, typing, a command,
 * a document put in from elsewhere. Only what a transaction changed is looked at.
 */
export const CleanText = Extension.create({
  name: 'cleanText',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPastedText: (text) => cleanText(text),
          transformPastedHTML: (html) => cleanText(html),
        },
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((tr) => tr.docChanged)) return null;
          const range = changedRange(trs, state.doc);
          // Part of the same step for undo as the change it cleans.
          return range && cleanBetween(state, range.from, range.to);
        },
      }),
    ];
  },
});
