// Telling a board file changed by something other than the canvas (a git pull, an editor) from the canvas's own writes
// (SPEC.md "Saved board"). The canvas keeps the text it last wrote or read; the file says the same, or it doesn't.

import { isDeepStrictEqual } from 'node:util';
import { isObject } from '../src/shared/guards.ts';
import { BOARD_VERSION, isReadableVersion } from '../src/shell/boardParse.ts';
import { withoutStamp } from './boardStamp.ts';

/** What a look at `board.json` found. */
export type OutsideLook =
  /** The file says what the canvas last wrote or read: its own write, or nothing new. */
  | { kind: 'same' }
  /** The file went away. Not news: the canvas keeps its board and writes it again at the next save. */
  | { kind: 'gone' }
  /** There's text this canvas can't read as a board (half a merge, an editor mid-save, a newer canvas's): left alone until it reads as one, and kept before a save replaces it. */
  | { kind: 'unreadable' }
  /** Someone else wrote this board. */
  | { kind: 'changed'; board: Record<string, unknown> };

/** Whether a parsed file is a board this canvas can read: an object, of a version it knows. */
export const isReadableBoard = (board: unknown): board is Record<string, unknown> =>
  isObject(board) && isReadableVersion(board.version);

/** Whether the text of a board file is one this canvas can read. Anything else is kept before it is replaced. */
export function canReadBoardText(text: string): boolean {
  try {
    return isReadableBoard(JSON.parse(text));
  } catch {
    return false;
  }
}

/** Whether the text is a board of a later version than this canvas reads: one an update of the canvas would open. */
export function isNewerBoardText(text: string): boolean {
  try {
    const board: unknown = JSON.parse(text);
    return isObject(board) && typeof board.version === 'number' && board.version > BOARD_VERSION;
  } catch {
    return false;
  }
}

/** Whether two texts say the same board: formatting and the order of keys aren't what a board says. */
function sameBoard(lastText: string | null, board: Record<string, unknown>): boolean {
  if (lastText === null) return false;
  try {
    const last: unknown = JSON.parse(lastText);
    return isObject(last) && isDeepStrictEqual(withoutStamp(last), withoutStamp(board));
  } catch {
    return false;
  }
}

export function lookAtBoardFile(lastText: string | null, text: string | null): OutsideLook {
  if (text === lastText) return { kind: 'same' };
  if (text === null) return { kind: 'gone' };
  try {
    const board: unknown = JSON.parse(text);
    if (!isReadableBoard(board)) return { kind: 'unreadable' };
    return sameBoard(lastText, board) ? { kind: 'same' } : { kind: 'changed', board };
  } catch {
    return { kind: 'unreadable' };
  }
}

/**
 * The board with a stamp later than the one before it. A file written by hand may keep the old stamp, which a tab
 * would take for its own save's, so what comes from outside gets a new one (in memory: the file isn't rewritten).
 */
export function restamped(board: Record<string, unknown>, previous: unknown, now: number): Record<string, unknown> {
  const savedAt = Math.max(now, typeof previous === 'number' ? previous + 1 : 0);
  return { ...board, savedAt };
}
