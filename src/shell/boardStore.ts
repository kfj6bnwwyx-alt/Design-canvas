// Keeping the board: in the project's `.canvas/` through the server, with browser storage holding what couldn't be sent.

import { type Board, defaultBoard, newId } from './board.ts';
import { BOARD_VERSION, MAX_SAVED, parseBoard } from './boardParse.ts';

const storageKey = (target: string) => `canvas:board:${target}`;

/** This page load, so a later load can tell the project's last save was its own. */
const PAGE_ID = newId('p');

const SAVED_API = '/__canvas/api/board/saved';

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
}

export function readHeldBoard(target: string): HeldBoard | null {
  try {
    const raw = localStorage.getItem(storageKey(target));
    if (raw && raw.length <= MAX_SAVED) {
      const data = JSON.parse(raw) as { base?: unknown; by?: unknown } | null;
      const board = parseBoard(data);
      if (!board) return null;
      return {
        board,
        base: typeof data?.base === 'number' ? data.base : null,
        by: typeof data?.by === 'string' ? data.by : null,
      };
    }
  } catch {
    // unavailable or corrupt storage: nothing held
  }
  return null;
}

export function holdBoard(target: string, board: Board, base: number | null): void {
  try {
    localStorage.setItem(storageKey(target), JSON.stringify({ version: BOARD_VERSION, ...board, base, by: PAGE_ID }));
  } catch {
    // private mode or full: only the project's copy remains
  }
}

export function releaseHeldBoard(target: string): void {
  try {
    localStorage.removeItem(storageKey(target));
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
  if (!saved.board) return true;
  if (!held.by) return false;
  return held.base === saved.savedAt || held.by === saved.savedBy;
}

/** The board to open: a held change if it's still current, else the project's, else a fresh one. */
export async function openBoard(target: string): Promise<{ board: Board; held: boolean; base: number | null }> {
  const data: unknown = await fetch(SAVED_API)
    .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
    .catch(() => null);
  const board = parseBoard(data);
  const { savedAt, savedBy } = savedFields(data);
  const held = readHeldBoard(target);
  if (held && heldBoardWins(held, { board, savedAt, savedBy })) return { board: held.board, held: true, base: savedAt };
  // A change someone else's save overtook is dropped; a board from before `.canvas/` is kept until the next save.
  if (held?.by) releaseHeldBoard(target);
  return { board: board ?? defaultBoard(target), held: false, base: savedAt };
}

/**
 * Save to the project and return the server's stamp. On failure browser storage holds the board, for the next load
 * to send, and this returns null.
 */
export async function sendBoard(target: string, board: Board, base: number | null): Promise<number | null> {
  const stamp = await fetch(SAVED_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: BOARD_VERSION, ...board, savedBy: PAGE_ID }),
  })
    .then((res) => (res.ok ? (res.json() as Promise<{ savedAt: number }>) : null))
    .then((body) => body?.savedAt ?? null)
    .catch(() => null);
  if (stamp === null) holdBoard(target, board, base);
  return stamp;
}
