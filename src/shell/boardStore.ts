// Keeping the board: in the project's `.canvas/` through the server, with browser storage holding what couldn't be sent.

import { type Board, defaultBoard, newId } from '../model/board.ts';
import { type BoardFix, type KeptHidden, serverFix } from '../model/boardChanges.ts';
import { BOARD_VERSION, MAX_SAVED, parseBoard } from '../model/boardParse.ts';
import { unhiddenIds } from '../model/unhidden.ts';
import { isDocSlug } from '../shared/docs.ts';
import { SINCE } from '../shared/savedBoard.ts';
import { acting } from './pageKey.ts';

/**
 * Where a held board is kept: by project as well as address, since every project's canvas runs on the same port by
 * default and so shares this storage (`projectKey` in server/canvas.ts). Null until the project is known: then nothing is held.
 */
const storageKey = (target: string, project: string | null) => (project ? `canvas:board:${project}:${target}` : null);
/** Where a board was held before projects were told apart: by address alone, so whose it was can't be read from it. */
const legacyKey = (target: string) => `canvas:board:${target}`;

/** This page load, so a later load can tell the project's last save was its own. */
/** This page's id in the boards it saves (`savedBy`), so that it can tell the announcement of its own save. */
export const PAGE_ID = newId('p');

const SAVED_API = '/__canvas/api/board/saved';
/** The most kept items read from one answer: as many as a board can hold of each. */
const MAX_KEPT = 1000;

/** A stamp and saver read from a saved board; the server's clock made the stamp. */
const savedFields = (data: unknown) => {
  const { savedAt, savedBy } = (data ?? {}) as { savedAt?: unknown; savedBy?: unknown };
  return {
    savedAt: typeof savedAt === 'number' ? savedAt : null,
    savedBy: typeof savedBy === 'string' ? savedBy : null,
  };
};

/**
 * A board browser storage is holding for the project: a change not sent yet, on top of the save stamped `base`
 * and made by page `by`. Without `by` it's from before boards lived in `.canvas/`.
 */
export interface HeldBoard {
  board: Board;
  base: number | null;
  by: string | null;
  /** Held under the address alone, before projects were told apart: it can't say which project it came from. */
  legacy: boolean;
}

/** One stored copy, read as untrusted; `project` is the one it must name, or null for a copy that names none. */
function parseHeld(raw: string | null, project: string | null): HeldBoard | null {
  if (!raw || raw.length > MAX_SAVED) return null;
  const data = JSON.parse(raw) as { base?: unknown; by?: unknown; project?: unknown } | null;
  if ((data?.project ?? null) !== project) return null;
  const board = parseBoard(data);
  if (!board) return null;
  return {
    board,
    base: typeof data?.base === 'number' ? data.base : null,
    by: typeof data?.by === 'string' ? data.by : null,
    legacy: project === null,
  };
}

/** What's held for this project, or else a copy from before projects were told apart. */
function readHeldBoard(target: string, project: string | null): HeldBoard | null {
  const key = storageKey(target, project);
  if (!key) return null;
  try {
    return parseHeld(localStorage.getItem(key), project) ?? parseHeld(localStorage.getItem(legacyKey(target)), null);
  } catch {
    // unavailable or corrupt storage: nothing held
  }
  return null;
}

/** Hold a board in browser storage; false when it couldn't be (no project known yet, private mode, storage full). */
export function holdBoard(target: string, project: string | null, board: Board, base: number | null): boolean {
  const key = storageKey(target, project);
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify({ version: BOARD_VERSION, ...board, base, by: PAGE_ID, project }));
    return true;
  } catch {
    // private mode or full: only the project's copy remains
    return false;
  }
}

/** Drop what's held for this project. A copy under the address alone is left unless `legacy`: it may be another project's. */
export function releaseHeldBoard(target: string, project: string | null, legacy = false): void {
  const key = storageKey(target, project);
  try {
    if (key) localStorage.removeItem(key);
    if (legacy) localStorage.removeItem(legacyKey(target));
  } catch {
    // unavailable storage held nothing
  }
}

/**
 * Whether a held board replaces the project's. No clocks are compared: it wins only if nobody else has saved since
 * it was held, so the project's stamp is still the one it was built on, or the last save was its own page's.
 */
export function heldBoardWins(
  held: HeldBoard,
  saved: { board: Board | null; savedAt: number | null; savedBy: string | null },
): boolean {
  // A copy from before projects were told apart is handed to a project with no board only if it's from before boards
  // lived in `.canvas/` at all; one made since could be another project's, and is left where it is.
  if (!saved.board) return !held.legacy || !held.by;
  if (!held.by) return false;
  return held.base === saved.savedAt || held.by === saved.savedBy;
}

/** The project's saved board as the server holds it now. */
export interface FetchedBoard {
  /** Null if there's none. */
  board: Board | null;
  savedAt: number | null;
  savedBy: string | null;
  /** Every save since the one asked about was a tab's, so what changed can be carried into undo's steps. */
  byTabs?: boolean;
}

/** The project's saved board, with its stamp and saver; `since` is the stamp of the one this tab has, if it has one. */
export async function fetchSaved(since?: number | null): Promise<FetchedBoard> {
  const asking = since === undefined ? undefined : { headers: { [SINCE]: String(since ?? 'none') } };
  const data: unknown = await acting(SAVED_API, asking)
    .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
    .catch(() => null);
  const byTabs = (data as { savedByTabs?: unknown } | null)?.savedByTabs === true;
  return { board: parseBoard(data), ...savedFields(data), byTabs };
}

/** The board to open: a held change if it's still current, else the project's, else a fresh one. */
export async function openBoard(
  target: string,
  project: string | null,
): Promise<{ board: Board; held: boolean; base: number | null; saved: Board | null }> {
  const { board, savedAt, savedBy } = await fetchSaved();
  const held = readHeldBoard(target, project);
  if (held && heldBoardWins(held, { board, savedAt, savedBy })) {
    // It's this project's now: the next save or the page's end holds it under the project's own key.
    if (held.legacy) releaseHeldBoard(target, project, true);
    return { board: held.board, held: true, base: savedAt, saved: board ?? defaultBoard(target) };
  }
  // A change someone else's save overtook is dropped; a board from before `.canvas/` is kept until the next save,
  // and a copy under the address alone stays, since it may be another project's.
  if (held?.by && !held.legacy) releaseHeldBoard(target, project);
  const opened = board ?? defaultBoard(target);
  return { board: opened, held: false, base: savedAt, saved: opened };
}

/** The document cards the server kept under their saved names, by id, from a save's answer; null for none. */
export function parseDocSlugs(answer: unknown): Record<string, string> | null {
  const slugs = (answer as { docSlugs?: unknown } | null)?.docSlugs;
  if (!slugs || typeof slugs !== 'object') return null;
  const kept = Object.entries(slugs).filter((e): e is [string, string] => isDocSlug(e[1]));
  return kept.length ? Object.fromEntries(kept) : null;
}

/** What the server kept hidden from this tab's save, from its answer; null for nothing. */
export function parseKept(answer: unknown): KeptHidden | null {
  const kept = (answer as { kept?: unknown } | null)?.kept;
  if (!kept || typeof kept !== 'object') return null;
  const { hidden, docs, notes, connectors } = kept as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_KEPT) : []);
  return {
    hidden: list(hidden).filter((id): id is string => typeof id === 'string'),
    docs: list(docs),
    notes: list(notes),
    connectors: list(connectors),
  };
}

/** The stamp of the board on disk, from a refused save's answer: the project's board is newer than the one sent. */
export function parseConflict(status: number, answer: unknown): number | null {
  const { conflict, savedAt } = (answer ?? {}) as { conflict?: unknown; savedAt?: unknown };
  return status === 409 && conflict === true && typeof savedAt === 'number' ? savedAt : null;
}

/** What one save came to: the server's stamp, or the stamp of a newer board that held it back, or neither. */
interface Sent {
  stamp: number | null;
  conflict: number | null;
  answer: unknown;
}

async function post(board: Board, base: number | null, keep: boolean, was: Board | null): Promise<Sent> {
  const res = await acting(SAVED_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // `base`: the save this board was built on, so the server can tell a tab that missed one (`keepSavedHidden`) and
    // hold the save back (`boardConflict`) unless `force`: the person chose to keep this board.
    body: JSON.stringify({
      version: BOARD_VERSION,
      ...board,
      savedBy: PAGE_ID,
      base,
      // What this tab un-hid, from the board it built on, so the server can tell that from a hide it never heard of.
      unhid: unhiddenIds(was, board),
      ...(keep && { force: true }),
    }),
  }).catch(() => null);
  const answer: unknown = res ? await res.json().catch(() => null) : null;
  const saved = res?.ok ? (answer as { savedAt?: unknown } | null)?.savedAt : null;
  return {
    stamp: typeof saved === 'number' ? saved : null,
    conflict: res ? parseConflict(res.status, answer) : null,
    answer,
  };
}

/**
 * Save to the project: the server's stamp, and what the server kept from the board as one change for the tab to adopt
 * (null when it kept nothing). On failure browser storage holds the board, for the next load to send, and the stamp is
 * null; `held` says whether storage took it. A save held back by a newer board on disk holds nothing, since the person
 * decides what happens to it: `conflict` is that board's stamp, and `keep` sends this board over it.
 */
export async function saveBoard(
  target: string,
  project: string | null,
  board: Board,
  base: number | null,
  keep = false,
  was: Board | null = null,
): Promise<{ stamp: number | null; fix: BoardFix | null; conflict: number | null; held: boolean }> {
  const { stamp, conflict, answer } = await post(board, base, keep, was);
  const held = stamp === null && conflict === null && holdBoard(target, project, board, base);
  const slugs = parseDocSlugs(answer);
  const kept = parseKept(answer);
  return { stamp, conflict, held, fix: slugs || kept ? serverFix({ slugs, kept }) : null };
}
