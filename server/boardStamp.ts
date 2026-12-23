// The saved board's stamp, kept out of the shared file (SPEC.md "Saved board"). A stamp is one machine's fact about
// which save a tab built on, so `board.json` holds the board alone and a save that changes nothing leaves the file
// alone. The stamp lives in memory, and in `board-stamp.json` (not in git) beside the text it was given to, so a
// restart keeps it when the file is as it was left.

import { createHash } from 'node:crypto';
import { isObject } from '../src/shared/guards.ts';

/** The file `board.json`'s stamp is kept in, with the hash of the text that stamp is for. */
export const STAMP_FILE = 'board-stamp.json';

/** What the sidecar says: a stamp and the text it was given to. */
export interface StampNote {
  savedAt: number;
  hash: string;
}

const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The board as it goes in the file: no stamp, and not which tab saved it (`savedBy` is only for the tabs' events). */
export function withoutStamp(board: object): object {
  const { savedAt: _stamp, savedBy: _by, ...rest } = board as Record<string, unknown>;
  return rest;
}

/** The text of a board file. */
export const boardFileText = (board: object): string => `${JSON.stringify(withoutStamp(board), null, 2)}\n`;

/**
 * What a board says, whoever saved it: its text without the stamp and without `savedBy`, the page that saved it. Two
 * tabs holding the same board differ only in that, and neither's save changes anything.
 */
export const boardSays = (board: object): string => boardFileText(board);

/** The sidecar's text for a stamp given to this text of the file. */
export const stampText = (savedAt: number, text: string): string => JSON.stringify({ savedAt, hash: hashOf(text) });

/** The sidecar read as untrusted: a stamp and a hash, or nothing. */
export function parseStampNote(text: string | null): StampNote | null {
  if (text === null || text.length > 500) return null;
  try {
    const note: unknown = JSON.parse(text);
    if (!isObject(note) || !Number.isSafeInteger(note.savedAt) || typeof note.hash !== 'string') return null;
    return { savedAt: note.savedAt as number, hash: note.hash };
  } catch {
    return null;
  }
}

const stampIn = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The stamp for a board file read at start. The sidecar's, when it was given to this very text (the file is as the
 * canvas left it); else one later than any stamp known, since the file changed while the canvas was down, and a tab that
 * built on the old one must be held back. A file from before stamps left the file carries its own.
 */
export function stampOnLoad(text: string, board: Record<string, unknown>, note: StampNote | null, now: number): number {
  const embedded = stampIn(board.savedAt);
  if (note && note.hash === hashOf(text)) return note.savedAt;
  const known = Math.max(note?.savedAt ?? -1, embedded ?? -1);
  if (note === null && embedded !== null) return embedded;
  return Math.max(now, known + 1);
}

/** The stamp of a board held in memory, or null for none. */
export function stampOf(board: unknown): number | null {
  const savedAt = isObject(board) ? board.savedAt : null;
  return typeof savedAt === 'number' ? savedAt : null;
}
