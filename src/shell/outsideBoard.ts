// A board file changed by something other than this canvas (a git pull, an edit by hand) reaches the open tab.

import type { Board } from '../model/board.ts';
import type { History } from '../model/history.ts';

/** What a tab does with the board the server now holds: take it, ask the person, or nothing. */
type OutsideAction = 'adopt' | 'ask' | 'ignore';

interface Facts {
  /** The board the server holds now, if the shell can read it. */
  board: Board | null;
  /** Its stamp, and the stamp of the save this tab last built on. */
  savedAt: number | null;
  base: number | null;
  /** This tab has changes the project's board doesn't hold yet (waiting to be sent, or on their way). */
  unsaved: boolean;
  /** Who saved the board the server holds (null for a change from outside), and this tab: its own save is no one else's. */
  savedBy?: string | null;
  me?: string;
}

/** A change this tab already knows, or a board it can't read, is left alone; one over unsaved changes is asked about. */
export function outsideAction({ board, savedAt, base, unsaved, savedBy, me }: Facts): OutsideAction {
  if (!board || savedAt === null || savedAt === base) return 'ignore';
  // A save of this tab's own that landed before its answer moved the base, as the look came back.
  if (me !== undefined && savedBy === me) return 'ignore';
  return unsaved ? 'ask' : 'adopt';
}

/** Whether this tab has changes the project's board doesn't hold: its board differs from what was saved, or a save is on its way. */
export const hasUnsaved = (mine: string, saved: string | null, queued: string | null): boolean =>
  mine !== saved || queued !== saved;

/** The stamp in a `board-changed` event, or null. */
export function changedStamp(data: unknown): number | null {
  const savedAt = (data as { savedAt?: unknown } | null)?.savedAt;
  return typeof savedAt === 'number' ? savedAt : null;
}

/** Who saved, in a `board-changed` event announcing a tab's save: that tab's page id, or null for a change from outside. */
export function changedBy(data: unknown): string | null {
  const by = (data as { savedBy?: unknown } | null)?.savedBy;
  return typeof by === 'string' ? by : null;
}

/** A board taken from outside, numbered so each is taken once. */
export interface Adopted {
  board: Board;
  /** The board this tab held before, when another open tab's save is what it took: its changes can be carried into undo. */
  carriedFrom: Board | null;
  n: number;
}

/**
 * Undo's history with nothing before the adopted board. Steps from before it hold the old board, and undoing into one
 * would save it over what was pulled; what the person changed here before it is theirs to have saved, not to undo.
 */
export const startedAt =
  <S extends { board: Board }>(board: Board) =>
  (h: History<S>): History<S> => ({ past: [], present: { ...h.present, board }, future: [] });
