// Which of the project's own images a document shows, so a published board can carry them.

import { isRemoteImage, type MdBlock, type MdInline, parseDocument } from './markdown.ts';

function inlineImages(nodes: MdInline[], into: Set<string>): void {
  for (const n of nodes) {
    if (n.t === 'image' && !isRemoteImage(n.src)) into.add(n.src);
    else if ('children' in n) inlineImages(n.children, into);
  }
}

/** The inline runs a block holds directly: a paragraph's or a heading's text, or a table's cells. */
function runsOf(block: MdBlock): MdInline[][] {
  if (block.t === 'paragraph' || block.t === 'heading') return [block.children];
  return block.t === 'table' ? [...block.head, ...block.rows.flat()] : [];
}

/** The blocks inside a block: a quote's, a list's items', a footnote's. */
function blocksIn(block: MdBlock): MdBlock[][] {
  if (block.t === 'quote') return [block.children];
  if (block.t === 'list') return block.items.map((item) => item.children);
  return block.t === 'notes' ? block.items.map((note) => note.children) : [];
}

function blockImages(blocks: MdBlock[], into: Set<string>): void {
  for (const b of blocks) {
    for (const run of runsOf(b)) inlineImages(run, into);
    for (const inner of blocksIn(b)) blockImages(inner, into);
  }
}

/**
 * The paths of the project's images a document shows, as `projectImagePath` gave them to its parser (`docs/shot.png`),
 * each once, in the order they first appear. An image at another site isn't one: it's loaded from there, on a click.
 */
export function projectImagesOf(text: string): string[] {
  const found = new Set<string>();
  blockImages(parseDocument(text), found);
  return [...found];
}
