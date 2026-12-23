// The pieces of a line kept as written (`mdPiece`): raw HTML, a footnote's marker, a reference link or image, a link or
// image with a title or to an address the canvas doesn't follow (relative, `mailto:`, `javascript:`). Each is one inline node holding its Markdown, shown as its characters, moved and deleted whole and
// never typed into, so the text around it stays formatted. `def` is a definition that makes a reference read as one:
// a block is read back on its own, away from the document's definitions, so it's read with those its pieces need.

import type { Node as PmNode } from '@tiptap/pm/model';
import { SEPARATOR } from '../../shared/markdown.ts';

export const isPiece = (node: PmNode): boolean => node.type.name === 'mdPiece';

/** A block of raw HTML in a list item or a quote, held whole. */
export const isHtmlBlock = (node: PmNode): boolean => node.type.name === 'mdHtml';

/** A piece's characters, or a block of raw HTML's: its Markdown. */
export const pieceText = (piece: PmNode): string => String(piece.attrs.md);

/** A piece as text of the same characters. */
export const asText = (piece: PmNode): PmNode => piece.type.schema.text(pieceText(piece) || ' ');

/** A reference of one part, `[ref]` or `[^1]`, which a bracket right after it could carry on as something else. */
export const isShort = (piece: PmNode): boolean => piece.attrs.kind === 'short' || piece.attrs.kind === 'note';

/** Whether a piece alone at the start of a list item would be its checkbox. */
export const isCheckbox = (piece: PmNode): boolean => /^\[x\]$/i.test(pieceText(piece));

/** Whether the node, or anything in it, passes the test. */
export function holds(node: PmNode, test: (child: PmNode) => boolean): boolean {
  let found = false;
  node.descendants((child) => {
    found ||= test(child);
    return !found;
  });
  return found;
}

/** Definitions put before a text for its references to read as such, closed off so none takes in what follows. */
const closedOff = (defs: Set<string>): string =>
  defs.size ? `${[...defs, SEPARATOR].map((d) => `${d}\n\n`).join('')}` : '';

/** The definitions the pieces in these nodes need, to be put before their Markdown when it's read on its own. */
export function standIns(...nodes: PmNode[]): string {
  const defs = new Set<string>();
  const add = (node: PmNode) => {
    if (isPiece(node) && node.attrs.def) defs.add(String(node.attrs.def));
  };
  for (const node of nodes) {
    add(node);
    node.descendants(add);
  }
  return closedOff(defs);
}
