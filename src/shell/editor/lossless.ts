// Whether the editor can hold a block of Markdown as what it means. The canvas's tree (`parseMarkdown`) turns some
// things into text to show them safely (a block of raw HTML) or leaves them out (a
// definition, what follows a code block's language): written back from the editor, those would be lost. Such a block is
// kept as written. Raw HTML, a footnote's marker, a reference, a link or image with a title, and one to an address the
// canvas doesn't follow (relative, `javascript:`) inside a line of text are each held as a piece of their own (`pieces.ts`), so their block stays formatted.

import type { Nodes } from 'mdast';
import { isTextAutolink, MAX_DEPTH, pieceKind, safeHref } from '../../shared/markdown.ts';

const PLAIN = new Set([
  'paragraph',
  'heading',
  'text',
  'emphasis',
  'strong',
  'delete',
  'inlineCode',
  'break',
  'blockquote',
  'list',
  'listItem',
  'table',
  'tableRow',
  'tableCell',
  'thematicBreak',
]);

/** Whether this node, alone, means no more than the canvas's tree says. */
function nodeFits(node: Nodes): boolean {
  if (PLAIN.has(node.type)) return true;
  switch (node.type) {
    case 'link':
      // An address GFM links but the canvas shows as text is held as that text, and written back as it.
      return isTextAutolink(node) || (!node.title && safeHref(node.url) !== null);
    case 'image':
      return !node.title && safeHref(node.url) !== null;
    case 'code':
      return !node.meta;
    default:
      return false;
  }
}

/** What holds a line of text, where raw HTML is a piece of the line and not a block. */
const HOLDS_TEXT = new Set(['paragraph', 'heading', 'tableCell', 'emphasis', 'strong', 'delete', 'link']);

/** Raw HTML in a line of text, on one line: a tag that runs over two can't go where a line can't end. */
const isInlineHtml = (node: Nodes, parent: Nodes | null) =>
  node.type === 'html' && !!parent && HOLDS_TEXT.has(parent.type) && !node.value.includes('\n');

/** Whether the node is held as a piece of its line, whatever is in it. */
const isHeldWhole = (node: Nodes, parent: Nodes | null) => isInlineHtml(node, parent) || pieceKind(node) !== null;

/** Whether every node in the block fits, no deeper than the tree goes. */
export function isLossless(node: Nodes, depth = 0, parent: Nodes | null = null): boolean {
  if (depth > MAX_DEPTH) return false;
  if (isHeldWhole(node, parent)) return true;
  if (!nodeFits(node)) return false;
  return !('children' in node) || node.children.every((child) => isLossless(child, depth + 1, node));
}
