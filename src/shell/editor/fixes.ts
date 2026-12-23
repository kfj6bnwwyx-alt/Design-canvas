// What the editor changes so it shows what was saved: formatting Markdown can't hold taken off (`fresh.ts`), and a
// table cell of several blocks made the one line a GFM cell is. Each fix is in the document as the ones before it left
// it, so they're applied in order.

import type { Node as PmNode } from '@tiptap/pm/model';
import type { Transform } from '@tiptap/pm/transform';

/** A mark taken off a run of text. */
export interface Removal {
  from: number;
  to: number;
  mark: string;
}

/** A range of content replaced: a table cell's blocks, by the one paragraph it's written as. */
export interface Replace {
  from: number;
  to: number;
  node: PmNode;
  /** A whole block made plain text, the last resort (`flattened` in `fresh.ts`). With neither this nor `html`, a cell. */
  flat?: boolean;
  /** Raw HTML made text, where Markdown can't hold it (`htmlFit.ts`). */
  html?: boolean;
}

export type Fix = Removal | Replace;

export const isRemoval = (fix: Fix): fix is Removal => 'mark' in fix;

/** A fix moved along by `by`: from a block's own document to where the block is in the editor's. */
export const shifted = (fix: Fix, by: number): Fix => ({ ...fix, from: fix.from + by, to: fix.to + by });

/** The fixes applied to a transform, in order. */
export function applyFixes<T extends Transform>(tr: T, fixes: Fix[]): T {
  for (const fix of fixes) {
    if (!isRemoval(fix)) tr.replaceWith(fix.from, fix.to, fix.node);
    else {
      const mark = tr.doc.type.schema.marks[fix.mark];
      if (mark) tr.removeMark(fix.from, fix.to, mark);
    }
  }
  return tr;
}

/** What was taken off or changed, once each: mark names, `cell` for a cell made one line, `flat`, `html`. */
export const fixNames = (fixes: Fix[]): string[] => [...new Set(fixes.map(fixName))];

/** What a fix changes: a mark's name, `flat`, `html`, or `cell`. */
export function fixName(fix: Fix): string {
  if (isRemoval(fix)) return fix.mark;
  return fix.flat ? 'flat' : fix.html ? 'html' : 'cell';
}
