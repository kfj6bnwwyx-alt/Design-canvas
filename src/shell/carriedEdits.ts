// What another browser changed in the edits, put into every step of this tab's undo history (as carriedChange.ts does
// for the board): undo and redo take back this tab's own changes, and never send the other's away.

import type { History } from '../model/history.ts';
import type { EditPages } from './editPages.ts';
import type { TrackedEdit } from './edits.ts';
import { mergeEdits, sameEdits } from './editsMerge.ts';

/** A list with another browser's changes merged in, numbered so each is taken once. */
export interface EditsCarried {
  /** The list this tab held, and the one it holds now. */
  before: TrackedEdit[];
  after: TrackedEdit[];
  /** Which addresses were one page for edits as they were merged. */
  pages?: EditPages;
  n: number;
}

/** Undo's history with the change from `before` to `after` made to the edits of every step, `after` being the present's. */
export const withEditsCarried =
  <S extends { edits: TrackedEdit[] }>({ before, after, pages }: EditsCarried) =>
  (h: History<S>): History<S> => {
    // Steps that shared a list go on sharing one, so that they still tell apart from those that changed it.
    const done = new Map<TrackedEdit[], TrackedEdit[]>([[before, after]]);
    const carried = (edits: TrackedEdit[]): TrackedEdit[] => {
      const had = done.get(edits);
      if (had) return had;
      const merged = mergeEdits(before, edits, after, { prefer: 'theirs', ...(pages && { pages }) });
      const next = sameEdits(merged, after) ? after : merged;
      done.set(edits, next);
      return next;
    };
    const carry = (s: S): S => ({ ...s, edits: carried(s.edits) });
    // A change of this tab's own made a moment ago and not yet a step: the step it was made from is kept.
    const unrecorded = !sameEdits(h.present.edits, before);
    return {
      past: (unrecorded ? [...h.past, h.present] : h.past).map(carry),
      present: { ...h.present, edits: after },
      future: unrecorded ? [] : h.future.map(carry),
    };
  };
