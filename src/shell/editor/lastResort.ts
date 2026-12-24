// The last resort when writing a document: a block nothing else keeps apart from the one before it written as plain
// text (`flattened`), which always reads back as itself. Only a block somebody changed is ever made plain text.

import type { Node as PmNode } from '@tiptap/pm/model';
import { type Fix, shifted } from './fixes.ts';
import { flattened } from './fresh.ts';
import type { Source } from './sourceDoc.ts';

/** A top-level block as it will be written. */
export interface Part {
  node: PmNode;
  text: string;
  lead: string;
  /** Where it was read from, while it's written as it was read; null once it's written afresh. */
  source: Source | null;
  /** Whether anyone changed it: decided once, when it's first made a part, whatever happens to `source` after. */
  edited: boolean;
  /** Where the block is in the editor's document, once the fixes of the blocks before it are made. */
  pos: number;
  /** Its size once its own fixes are made. */
  size: number;
  /** What the editor changes so it shows what's written (`fixes.ts`), from the document's start. */
  fixes: Fix[];
  /** How many letters of it, written afresh, are HTML character references. */
  coded?: number;
  /** What it must read as, when that isn't what it was read as or what its text reads as alone (it was closed). */
  reading?: string;
  /** Known to read as it did: it's where it was, after the blocks it followed. */
  settled?: boolean;
}

/** A changed block as a plain paragraph, which the editor then shows in its place. False for one nobody changed. */
function flattenPart(part: Part, prev: Part | undefined, next: string | null): boolean {
  if (!part.edited) return false;
  const flat = flattened(part.node, { before: prev?.text ?? null, after: next });
  if (!flat?.md) return false;
  const fixes = flat.fixes.map((f) => shifted(f, part.pos));
  Object.assign(part, {
    text: flat.md,
    node: flat.node,
    fixes,
    size: flat.node.nodeSize,
    reading: undefined,
    coded: 0,
  });
  return true;
}

/** Some blocks made plain text, kept if they then fit, else put back as they were. */
function attempt(changed: Part[], flatten: () => boolean, fits: () => boolean): boolean {
  const was = changed.map((p) => ({ ...p }));
  if (flatten() && fits()) return true;
  changed.forEach((p, i) => {
    Object.assign(p, was[i]);
  });
  return false;
}

/**
 * The last resort, when nothing else keeps a block apart from the one before: this one as plain text, or else the one
 * before (if it's what runs on), or else both. Plain text reads as itself after anything the blocks before have already
 * been kept apart from, so nothing earlier is touched.
 */
export function lastResort(parts: Part[], part: Part, next: string | null, fits: () => boolean): boolean {
  const prev = parts.at(-1);
  if (attempt([part], () => flattenPart(part, prev, next), fits)) return true;
  if (!prev) return false;
  const earlier = parts.at(-2);
  const flattenPrev = () => flattenPart(prev, earlier, part.text);
  return (
    attempt([prev], flattenPrev, fits) ||
    attempt([prev, part], () => flattenPrev() && flattenPart(part, prev, next), fits)
  );
}
