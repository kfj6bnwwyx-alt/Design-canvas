// What another tab saved, put into every step of this tab's undo history, so taking it doesn't start the history over.
// Steps keep what this tab did; what the other tab added, took off or changed is where it left it in all of them, so
// undo and redo never send it away. A thing both tabs changed is as the other tab left it in every step that has it,
// which makes this tab's undo of its own change to that thing a press that changes nothing.

import type { Board } from './board.ts';
import { docsOf } from './boardChanges.ts';
import type { History } from './history.ts';

interface Item {
  id: string;
}

/** How a list of things on the board differs from its earlier self. */
interface Delta<T extends Item> {
  added: T[];
  removed: Set<string>;
  changed: Map<string, T>;
}

function deltaOf<T extends Item>(before: readonly T[], after: readonly T[]): Delta<T> {
  const was = new Map(before.map((t) => [t.id, t]));
  const now = new Set(after.map((t) => t.id));
  const changed = new Map<string, T>();
  const added: T[] = [];
  for (const t of after) {
    const old = was.get(t.id);
    if (!old) added.push(t);
    else if (JSON.stringify(old) !== JSON.stringify(t)) changed.set(t.id, t);
  }
  return { added, removed: new Set(before.filter((t) => !now.has(t.id)).map((t) => t.id)), changed };
}

function applied<T extends Item>(list: readonly T[], d: Delta<T>): T[] {
  const kept = list.filter((t) => !d.removed.has(t.id)).map((t) => d.changed.get(t.id) ?? t);
  const had = new Set(list.map((t) => t.id));
  return [...kept, ...d.added.filter((t) => !had.has(t.id))];
}

interface Deltas {
  frames: Delta<Board['frames'][number]>;
  notes: Delta<Board['notes'][number]>;
  docs: Delta<NonNullable<Board['docs']>[number]>;
  connectors: Delta<Board['connectors'][number]>;
}

/** The board with what changed between two others, taken to it. */
function carriedTo(b: Board, d: Deltas): Board {
  const docs = applied(docsOf(b), d.docs);
  return {
    ...b,
    frames: applied(b.frames, d.frames),
    notes: applied(b.notes, d.notes),
    connectors: applied(b.connectors, d.connectors),
    ...((b.docs || docs.length > 0) && { docs }),
  };
}

/**
 * Undo's history with the change from `before` to `after` made in every step, and `after` as the present board. The
 * present's other parts (edits, drafts) are as they were.
 */
export const withChangeCarried =
  <S extends { board: Board }>(before: Board, after: Board) =>
  (h: History<S>): History<S> => {
    const d: Deltas = {
      frames: deltaOf(before.frames, after.frames),
      notes: deltaOf(before.notes, after.notes),
      docs: deltaOf(docsOf(before), docsOf(after)),
      connectors: deltaOf(before.connectors, after.connectors),
    };
    const carry = (s: S): S => ({ ...s, board: carriedTo(s.board, d) });
    return {
      past: h.past.map(carry),
      present: { ...h.present, board: after },
      future: h.future.map(carry),
    };
  };
