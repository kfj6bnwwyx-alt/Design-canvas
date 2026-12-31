// What another tab saved, put into every step of this tab's undo history, so taking it doesn't start the history over.
// Steps keep what this tab did; what the other tab added, took off or changed is where it left it in all of them, so
// undo and redo never send it away. A thing both tabs changed is as the other tab left it in every step that has it,
// so this tab's own change to that thing is no longer a step: steps the carrying made alike are one.

import type { Board, Connector } from './board.ts';
import { docsOf, headingsOf } from './boardChanges.ts';
import type { History } from './history.ts';

export interface Item {
  id: string;
}

/** How a list of things on the board differs from its earlier self. */
export interface Delta<T extends Item> {
  added: T[];
  removed: Set<string>;
  changed: Map<string, T>;
}

export function deltaOf<T extends Item>(before: readonly T[], after: readonly T[]): Delta<T> {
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
  headings: Delta<NonNullable<Board['headings']>[number]>;
  connectors: Delta<Board['connectors'][number]>;
}

/** Whether a line's end is on open canvas, or on a thing that's there. */
const endHolds = (end: Connector['from'], there: Set<string>) => !('item' in end) || there.has(end.item);

/** The board with what changed between two others, taken to it. A line carried to a step keeps both its ends there. */
function carriedTo(b: Board, d: Deltas): Board {
  const docs = applied(docsOf(b), d.docs);
  const frames = applied(b.frames, d.frames);
  const notes = applied(b.notes, d.notes);
  const headings = applied(headingsOf(b), d.headings);
  const there = new Set([...frames, ...notes, ...docs].map((t) => t.id));
  return {
    ...b,
    frames,
    notes,
    // A step from before this tab added a thing doesn't have it, so a line the other tab drew to it has no end there.
    connectors: applied(b.connectors, d.connectors).filter((c) => endHolds(c.from, there) && endHolds(c.to, there)),
    ...((b.docs || docs.length > 0) && { docs }),
    ...((b.headings || headings.length > 0) && { headings }),
  };
}

const says = (b: Board) => JSON.stringify(b);

/** Whether two steps are one to a person: the same board, and the very same of everything else a step holds. */
function alike<S extends { board: Board }>(a: S, b: S): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof S>;
  for (const key of keys) if (key !== 'board' && a[key] !== b[key]) return false;
  return says(a.board) === says(b.board);
}

/** The steps that differ from the one after them (`next` after the last), so no press of undo changes nothing. */
function distinctBefore<S extends { board: Board }>(steps: S[], next: S): S[] {
  return steps.filter((s, i) => !alike(s, steps[i + 1] ?? next));
}

/** The steps that differ from the one before them (`prev` before the first). */
function distinctAfter<S extends { board: Board }>(steps: S[], prev: S): S[] {
  return steps.filter((s, i) => !alike(s, steps[i - 1] ?? prev));
}

/**
 * Undo's history with the change from `before` (the board this tab held) to `after` made in every step, and `after` as
 * the present board. The present's other parts (edits, drafts) are as they were.
 */
export const withChangeCarried =
  <S extends { board: Board }>(before: Board, after: Board) =>
  (h: History<S>): History<S> => {
    const d: Deltas = {
      frames: deltaOf(before.frames, after.frames),
      notes: deltaOf(before.notes, after.notes),
      docs: deltaOf(docsOf(before), docsOf(after)),
      headings: deltaOf(headingsOf(before), headingsOf(after)),
      connectors: deltaOf(before.connectors, after.connectors),
    };
    const carry = (s: S): S => ({ ...s, board: carriedTo(s.board, d) });
    const present = { ...h.present, board: after };
    // A change of this tab's own made a moment ago, saved but not yet a step: the step it was made from is kept, as it
    // would have been, and what could be redone before it can't be now.
    const unrecorded = says(h.present.board) !== says(before);
    const past = unrecorded ? [...h.past, h.present] : h.past;
    const future = unrecorded ? [] : h.future;
    return {
      past: distinctBefore(past.map(carry), present),
      present,
      future: distinctAfter(future.map(carry), present),
    };
  };
