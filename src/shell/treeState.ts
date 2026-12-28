// What the Layers tab decides about its rows (src/shared/elementTree.ts): which are open, where the keys are and what a
// key does. Pure: the asking is treeReader.ts.

import type { TreeRow } from '../shared/elementTree.ts';
import { movedBy } from './outlineKeys.ts';

export interface TreeView {
  open: ReadonlySet<string>;
  /** The row the keys are on, by id, so a new reading doesn't move it. */
  cursor: string | null;
}

export type TreeStep =
  | { kind: 'move'; to: string }
  | { kind: 'toggle'; id: string; open: boolean }
  | { kind: 'pick'; id: string }
  | { kind: 'to-filter' }
  | { kind: 'close' }
  | { kind: 'none' };

const NOTHING: TreeStep = { kind: 'none' };

const moveTo = (row: TreeRow | undefined): TreeStep => (row ? { kind: 'move', to: row.id } : NOTHING);

const toggle = (row: TreeRow, open: boolean): TreeStep => ({ kind: 'toggle', id: row.id, open });

/** Right: opens a closed row, and goes to the first row inside an open one. */
function into(rows: readonly TreeRow[], at: number): TreeStep {
  const row = rows[at];
  if (row?.open === false) return toggle(row, true);
  const next = rows[at + 1];
  return row && next && next.depth > row.depth ? moveTo(next) : NOTHING;
}

/** Left: closes an open row, and goes to the parent from any other. */
function outOf(rows: readonly TreeRow[], at: number): TreeStep {
  const row = rows[at];
  if (!row) return NOTHING;
  if (row.open) return toggle(row, false);
  return moveTo(rows.slice(0, at).findLast((r) => r.depth < row.depth));
}

/** Up, down and the rest of the outline's list keys. With no row under the keys, any of them starts at an end. */
function along(key: string, rows: readonly TreeRow[], at: number): TreeStep {
  const to = movedBy(key, at, rows.length);
  return to === null ? NOTHING : moveTo(rows[Math.max(0, to)]);
}

/** What a key does in the tree. The panel keeps every key but `none` from the board. */
export function treeKeyStep(key: string, typed: boolean, rows: readonly TreeRow[], cursor: string | null): TreeStep {
  if (key === 'Escape') return { kind: 'close' };
  // Typing from the tree goes to the filter, not to the board's shortcuts.
  if (typed) return { kind: 'to-filter' };
  const at = rows.findIndex((r) => r.id === cursor);
  if (key === 'Enter') return at < 0 ? NOTHING : { kind: 'pick', id: rows[at].id };
  if (key === 'ArrowRight') return into(rows, at);
  if (key === 'ArrowLeft') return outOf(rows, at);
  return along(key, rows, at);
}

function settledCursor(cursor: string | null, before: readonly TreeRow[], after: readonly TreeRow[]): string | null {
  if (cursor === null || after.some((r) => r.id === cursor)) return cursor;
  const at = before.findIndex((r) => r.id === cursor);
  return at < 0 ? null : (after[Math.min(at, after.length - 1)]?.id ?? null);
}

/** After a new reading: open ids that are gone are dropped, and a cursor that is gone goes to the row now at its place. */
export function settled(view: TreeView, before: readonly TreeRow[], after: readonly TreeRow[]): TreeView {
  return {
    open: new Set(after.filter((r) => r.open).map((r) => r.id)),
    cursor: settledCursor(view.cursor, before, after),
  };
}

/**
 * `settled` for any reading. A filter's matches are listed flat, so a row that isn't among them isn't gone: the open
 * rows stay as they were, for when the filter is cleared. And a place among the matches is no place in the tree, so a
 * cursor isn't moved from the one to the other by where it stood.
 */
export function settledAnswer(
  view: TreeView,
  before: readonly TreeRow[],
  after: readonly TreeRow[],
  filtered: boolean,
  wasFiltered: boolean,
): TreeView {
  const places = filtered === wasFiltered ? before : [];
  return filtered
    ? { open: view.open, cursor: settledCursor(view.cursor, places, after) }
    : settled(view, places, after);
}

/** A row and the rows it is inside, as far as the rows shown say. */
function chainTo(rows: readonly TreeRow[], id: string): string[] {
  const chain = [id];
  const at = rows.findIndex((r) => r.id === id);
  let depth = rows[at]?.depth ?? 0;
  for (let i = at - 1; i >= 0 && depth > 0; i--) {
    if (rows[i].depth >= depth) continue;
    depth = rows[i].depth;
    chain.push(rows[i].id);
  }
  return chain;
}

/**
 * The open ids to ask with, no more than `max`. When there are too many, the row opened last and what is above it stay,
 * then the shallowest: closing a row near the top would take everything inside it off the screen.
 */
export function openToSend(open: ReadonlySet<string>, rows: readonly TreeRow[], max: number): string[] {
  const ids = [...open];
  if (ids.length <= max) return ids;
  const depths = new Map(rows.map((r) => [r.id, r.depth]));
  const byDepth = ids.toSorted((a, b) => (depths.get(a) ?? 0) - (depths.get(b) ?? 0));
  return [...new Set([...chainTo(rows, ids[ids.length - 1]), ...byDepth])].slice(0, max);
}

const sameRow = (a: TreeRow, b: TreeRow): boolean =>
  a.id === b.id &&
  a.depth === b.depth &&
  a.kind === b.kind &&
  a.name === b.name &&
  a.tag === b.tag &&
  a.open === b.open &&
  a.hidden === b.hidden &&
  a.more === b.more;

export function sameRows(a: readonly TreeRow[], b: readonly TreeRow[]): boolean {
  return a.length === b.length && a.every((row, i) => sameRow(row, b[i]));
}
