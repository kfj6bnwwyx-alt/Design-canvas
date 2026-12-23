// Raw HTML in a line of text (`mdHtml`) where Markdown can't hold it: a `|` in it ends a table cell, and there's no
// writing it there that reads back as the same HTML. Such a piece, dragged or joined into a cell, becomes text.

import type { Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { applyFixes, type Replace } from './fixes.ts';

/** A `|` with no backslash before it. */
const BARE_PIPE = /(^|[^\\])(\\\\)*\|/;

/** A piece of raw HTML as text of the same characters. */
export const htmlText = (piece: PmNode): PmNode => piece.type.schema.text(String(piece.attrs.html) || ' ');

/** The block with raw HTML a cell can't hold made text, and the fixes that do it, from the last back. */
export function fitHtml(node: PmNode): { node: PmNode; fixes: Replace[] } {
  const fixes: Replace[] = [];
  let cell = false;
  // The block sits at 0 in a document of its own, so a place in it is one past its place in the block.
  node.descendants((child, pos, parent) => {
    if (parent?.type.spec.tableRole) cell = true;
    else if (!child.isInline) cell = false;
    if (cell && child.type.name === 'mdHtml' && BARE_PIPE.test(child.attrs.html))
      fixes.unshift({ from: pos + 1, to: pos + 2, node: htmlText(child).mark(child.marks), html: true });
  });
  if (!fixes.length) return { node, fixes };
  const doc = applyFixes(new Transform(node.type.schema.node('doc', null, [node])), fixes).doc;
  return { node: doc.firstChild as PmNode, fixes };
}
