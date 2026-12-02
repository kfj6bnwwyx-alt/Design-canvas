// What a stale tab can't undo on the saved board (SPEC.md phase 9). A tab sends its whole board, with `base`, the
// stamp of the save it built on. If that isn't the saved board's stamp, the tab missed a save, and what it says about
// *Hide from AI* may simply be out of date: a card or note the saved board hides stays hidden, and one the stale tab
// took off is put back, so a document never becomes readable by Claude because a tab hadn't heard. An un-hide or a
// removal from a tab that's up to date is taken as it is. The board is the shell's to validate: this reads it as
// untrusted and keeps everything else as sent.

import { isObject } from '../src/shared/guards.ts';

type Item = Record<string, unknown> & { id: string };

/** What was kept, for the tab to adopt: the ids it sent unhidden, and the hidden cards and notes it had taken off. */
export interface KeptHidden {
  hidden: string[];
  docs: Item[];
  notes: Item[];
}

const KINDS = ['docs', 'notes'] as const;

const itemsOf = (board: unknown, kind: (typeof KINDS)[number]): unknown[] =>
  isObject(board) && Array.isArray(board[kind]) ? board[kind] : [];

const isItem = (v: unknown): v is Item => isObject(v) && typeof v.id === 'string';

/** One kind of item: the sent list with the saved hidden ones kept. */
function keepKind(saved: unknown, sent: object, kind: (typeof KINDS)[number], kept: KeptHidden): unknown[] {
  const hiddenNow = new Map(
    itemsOf(saved, kind)
      .filter((i): i is Item => isItem(i) && i.hiddenFromAI === true)
      .map((i) => [i.id, i]),
  );
  const list = itemsOf(sent, kind).map((item) => {
    if (!isItem(item) || !hiddenNow.has(item.id)) return item;
    hiddenNow.delete(item.id);
    if (item.hiddenFromAI === true) return item;
    kept.hidden.push(item.id);
    return { ...item, hiddenFromAI: true };
  });
  kept[kind].push(...hiddenNow.values());
  return [...list, ...hiddenNow.values()];
}

/** The board to save from what a tab sent on top of the save stamped `base`. */
export function keepSavedHidden(
  saved: unknown,
  sent: object,
  base: unknown,
): { board: object; kept: KeptHidden | null } {
  if (!isObject(saved) || base === saved.savedAt) return { board: sent, kept: null };
  const kept: KeptHidden = { hidden: [], docs: [], notes: [] };
  const docs = keepKind(saved, sent, 'docs', kept);
  const notes = keepKind(saved, sent, 'notes', kept);
  if (!kept.hidden.length && !kept.docs.length && !kept.notes.length) return { board: sent, kept: null };
  return { board: { ...sent, docs, notes }, kept };
}
