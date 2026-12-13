// Claude putting a note on the board over MCP (add_note).

import { isObject } from './guards.ts';
import { isPath } from './paths.ts';

/** As much as a note Claude makes may say: a sentence or a few lines, not a document (write_doc is for those). */
export const MAX_NOTE_COMMAND_TEXT = 2000;

export interface AddNoteRequest {
  /** Bold text is marked **like this**, as get_board_notes gives it. */
  text: string;
  /** A screen the note is about: it goes beside it. */
  near?: { page: string; device?: string };
}

function parseNear(v: unknown): AddNoteRequest['near'] | null {
  if (!isObject(v) || !isPath(v.page)) return null;
  const device = typeof v.device === 'string' && v.device.length > 0 && v.device.length <= 64 ? v.device : undefined;
  return { page: v.page, ...(device && { device }) };
}

export function parseAddNote(data: unknown): AddNoteRequest | null {
  if (!isObject(data) || typeof data.text !== 'string') return null;
  const text = data.text.trim();
  if (!text || text.length > MAX_NOTE_COMMAND_TEXT) return null;
  if (data.near === undefined) return { text };
  const near = parseNear(data.near);
  return near ? { text, near } : null;
}
