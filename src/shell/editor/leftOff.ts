// Formatting a way of writing a block leaves off: emphasis kept off punctuation at its ends, where Markdown can't
// hold it there. Found by reading the Markdown back and comparing it with the block, letter by letter, so the editor
// can take the same formatting off and show what was saved.

import type { Node as PmNode } from '@tiptap/pm/model';
import type { Removal } from './fresh.ts';

/** The marks on each letter of a text block, by its position in the block's own document (the block at 0). */
function letters(text: PmNode, start: number): Map<number, string[]> {
  const out = new Map<number, string[]>();
  text.forEach((child, offset) => {
    if (!child.isText) return;
    const names = child.marks.map((m) => m.type.name);
    for (let k = 0; k < child.nodeSize; k++) out.set(start + offset + k, names);
  });
  return out;
}

/** A block's text blocks, each with where its content starts in the block's own document. */
function textBlocks(block: PmNode): { node: PmNode; start: number }[] {
  if (block.isTextblock) return [{ node: block, start: 1 }];
  const out: { node: PmNode; start: number }[] = [];
  block.descendants((child, pos) => {
    if (!child.isTextblock) return true;
    out.push({ node: child, start: pos + 2 });
    return false;
  });
  return out;
}

/** Removals of one mark over neighbouring letters, joined. */
function joinUp(removals: Removal[]): Removal[] {
  const out: Removal[] = [];
  for (const r of removals) {
    const last = out.findLast((x) => x.mark === r.mark && x.to === r.from);
    if (last) last.to = r.to;
    else out.push({ ...r });
  }
  return out;
}

/** The letters of one text block that lost a mark; null if the other has one this hasn't, or other letters. */
function lostIn(mine: Map<number, string[]>, theirs: Map<number, string[]>): Removal[] | null {
  if (mine.size !== theirs.size) return null;
  const out: Removal[] = [];
  for (const [pos, names] of mine) {
    const other = theirs.get(pos);
    if (!other || other.some((n) => !names.includes(n))) return null;
    for (const n of names) if (!other.includes(n)) out.push({ from: pos, to: pos + 1, mark: n });
  }
  return out;
}

/**
 * The marks `block` has that `back` (what its Markdown reads as) hasn't, letter by letter: [] when it has them all,
 * null when they can't be matched up (other text, or a mark the block hasn't).
 */
export function marksLeftOff(block: PmNode, back: PmNode): Removal[] | null {
  const mine = textBlocks(block);
  const theirs = textBlocks(back);
  if (mine.length !== theirs.length) return null;
  const out: Removal[] = [];
  for (const [i, text] of mine.entries()) {
    const other = theirs[i] as (typeof theirs)[number];
    if (other.node.textContent !== text.node.textContent || other.start !== text.start) return null;
    const lost = lostIn(letters(text.node, text.start), letters(other.node, other.start));
    if (!lost) return null;
    out.push(...lost);
  }
  return joinUp(out);
}
