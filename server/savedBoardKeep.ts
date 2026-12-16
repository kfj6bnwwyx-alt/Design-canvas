// What a stale tab can't undo on the saved board (SPEC.md phase 9). A tab sends its whole board, with `base`, the
// stamp of the save it built on. If that isn't the saved board's stamp, the tab missed a save, and what it says about
// *Hide from AI* may simply be out of date: a card or note the saved board hides stays hidden, and one the stale tab
// took off is put back (with the lines that were attached to it), so a document never becomes readable by Claude
// because a tab hadn't heard. An un-hide or a removal from a tab that's up to date is taken as it is, and so is the
// un-hide of a card the stale tab says it un-hid: it names those from the board it built on, where the card was
// hidden, so a tab that never saw the hide names nothing and the card stays hidden. The board is the shell's to validate: this reads it as
// untrusted and keeps everything else as sent.

import { isObject } from '../src/shared/guards.ts';

type Item = Record<string, unknown> & { id: string };

/** What was kept, for the tab to adopt: the ids it sent unhidden, and the hidden cards and notes it had taken off. */
export interface KeptHidden {
  hidden: string[];
  docs: Item[];
  notes: Item[];
  /** The lines that were attached to the cards and notes put back, which the tab had taken off with them. */
  connectors: Item[];
}

const KINDS = ['docs', 'notes'] as const;

const itemsOf = (board: unknown, kind: (typeof KINDS)[number] | 'connectors'): unknown[] =>
  isObject(board) && Array.isArray(board[kind]) ? board[kind] : [];

const isItem = (v: unknown): v is Item => isObject(v) && typeof v.id === 'string';

/** One kind of item: the sent list with the saved hidden ones kept. */
function keepKind(
  saved: unknown,
  sent: object,
  kind: (typeof KINDS)[number],
  kept: KeptHidden,
  unhid: ReadonlySet<string>,
): unknown[] {
  const hiddenNow = new Map(
    itemsOf(saved, kind)
      .filter((i): i is Item => isItem(i) && i.hiddenFromAI === true)
      .map((i) => [i.id, i]),
  );
  const list = itemsOf(sent, kind).map((item) => {
    if (!isItem(item) || !hiddenNow.has(item.id)) return item;
    hiddenNow.delete(item.id);
    if (item.hiddenFromAI === true || unhid.has(item.id)) return item;
    kept.hidden.push(item.id);
    return { ...item, hiddenFromAI: true };
  });
  kept[kind].push(...hiddenNow.values());
  return [...list, ...hiddenNow.values()];
}

const endItem = (end: unknown): unknown => (isObject(end) ? end.item : undefined);

/** The sent lines, and the saved ones attached to a card or note put back that the tab no longer has. */
function keepLines(saved: unknown, sent: object, kept: KeptHidden): unknown[] {
  const list = itemsOf(sent, 'connectors');
  const back = new Set([...kept.docs, ...kept.notes].map((i) => i.id));
  const have = new Set(list.filter(isItem).map((c) => c.id));
  const lines = itemsOf(saved, 'connectors').filter(
    (c): c is Item =>
      isItem(c) && !have.has(c.id) && (back.has(endItem(c.from) as string) || back.has(endItem(c.to) as string)),
  );
  kept.connectors.push(...lines);
  return [...list, ...lines];
}

/** The board to save from what a tab sent on top of the save stamped `base`. */
export function keepSavedHidden(
  saved: unknown,
  sent: object,
  base: unknown,
  unhid: unknown = [],
): { board: object; kept: KeptHidden | null } {
  if (!isObject(saved) || base === saved.savedAt) return { board: sent, kept: null };
  const kept: KeptHidden = { hidden: [], docs: [], notes: [], connectors: [] };
  const named = new Set(Array.isArray(unhid) ? unhid.filter((id): id is string => typeof id === 'string') : []);
  const docs = keepKind(saved, sent, 'docs', kept, named);
  const notes = keepKind(saved, sent, 'notes', kept, named);
  if (!kept.hidden.length && !kept.docs.length && !kept.notes.length) return { board: sent, kept: null };
  return { board: { ...sent, docs, notes, connectors: keepLines(saved, sent, kept) }, kept };
}
