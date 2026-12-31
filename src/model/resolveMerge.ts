// What to do with a board the project holds that this tab's own changes sit over: merged, or the person's to choose
// (SPEC.md "Saved board"). The merge itself is `mergeBoards`; this adds what a board loaded from disk is held to.

import type { Board } from './board.ts';
import { COLLECTIONS, mergeBoards } from './boardMerge.ts';
import { parseBoard } from './boardParse.ts';

/** Merged boards tried in a row before a person is asked, each built on a newer board than the one before. */
export const MAX_MERGES = 3;

export type Resolution =
  /** The two boards are one: nothing clashed (or this tab's value won), and the board is as a loaded one would be. */
  | { kind: 'merged'; board: Board }
  /** The person chooses. `things` clash, and `canMerge` says whether *Keep both* could settle it. */
  | { kind: 'ask'; things: number; canMerge: boolean };

const sizes = (b: Board) => COLLECTIONS.map((name) => ((b as unknown as Record<string, unknown[]>)[name] ?? []).length);

/** The board as a load would take it, or null when a limit (the most screens, notes, lines) would cut something off. */
function withinLimits(merged: Board): Board | null {
  const read = parseBoard(JSON.parse(JSON.stringify(merged)));
  return read && sizes(read).join() === sizes(merged).join() ? read : null;
}

/** Merge this tab's board into the project's, from the board both started from; without one, or past a limit, ask. */
export function resolveMerge(base: Board | null, mine: Board, theirs: Board, keepMine = false): Resolution {
  if (!base) return { kind: 'ask', things: 0, canMerge: false };
  const { board, clashes } = mergeBoards(base, mine, theirs, { keepMine });
  const things = new Set(clashes.map((c) => `${c.collection}:${c.id}`)).size;
  const read = withinLimits(board);
  if (!read) return { kind: 'ask', things, canMerge: false };
  return things > 0 && !keepMine ? { kind: 'ask', things, canMerge: true } : { kind: 'merged', board: read };
}
