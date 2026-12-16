// Claude putting a note on the board over MCP (add_note).

import { isDocSlug } from './docs.ts';
import { isObject } from './guards.ts';
import { type PointRequest, parsePoint } from './lineCommands.ts';
import { isPath } from './paths.ts';

/** As much as a note Claude makes may say: a sentence or a few lines, not a document (write_doc is for those). */
export const MAX_NOTE_COMMAND_TEXT = 2000;

/** Which way from the thing a note goes: to its right, or below it. */
export const NOTE_SIDES = ['right', 'below'] as const;
export type NoteSide = (typeof NOTE_SIDES)[number];

/**
 * What a note is put beside: a screen (by its page, as in list_screens), another note (by the id get_board_notes gives)
 * or a document's card (by its slug). The note lands there, or in the nearest free space to it.
 */
export type Near<Side extends string> =
  | { page: string; device?: string; side?: Side }
  | { note: string; side?: Side }
  | { doc: string; side?: Side };
export type NoteNear = Near<NoteSide>;

export interface AddNoteRequest {
  /** Bold text is marked **like this**, as get_board_notes gives it. */
  text: string;
  near?: NoteNear;
  /**
   * Or a spot of open canvas, as draw_line's points are: an offset in board units from the top left of a screen
   * (negative, or past its size, is outside it). The note's top left goes there, or to the nearest free space.
   */
  point?: PointRequest;
}

/** Why a note can't be beside something and at a spot both. */
export const NEAR_AND_POINT = 'Give either near (beside something) or point (a spot of open canvas), not both.';

const MAX_ID = 64;
const MAX_DEVICE = 64;

const sideOf = <Side extends string>(v: unknown, sides: readonly Side[]): { side?: Side } | null => {
  if (v === undefined) return {};
  return sides.includes(v as Side) ? { side: v as Side } : null;
};

/** What the request is beside, from untrusted JSON, or null when it names nothing the board could have. */
export const parseNear = (v: unknown): NoteNear | null => parseNearBy(v, NOTE_SIDES);

/** The same for a request with its own sides (a heading may go to the left of a thing, or above it). */
export function parseNearBy<Side extends string>(v: unknown, sides: readonly Side[]): Near<Side> | null {
  if (!isObject(v)) return null;
  const side = sideOf(v.side, sides);
  if (!side) return null;
  if (typeof v.note === 'string') return v.note && v.note.length <= MAX_ID ? { note: v.note, ...side } : null;
  if (v.doc !== undefined) return isDocSlug(v.doc) ? { doc: v.doc, ...side } : null;
  if (!isPath(v.page)) return null;
  const device =
    typeof v.device === 'string' && v.device.length > 0 && v.device.length <= MAX_DEVICE ? v.device : undefined;
  return { page: v.page, ...(device && { device }), ...side };
}

export function parseAddNote(data: unknown): AddNoteRequest | null {
  if (!isObject(data) || typeof data.text !== 'string') return null;
  const text = data.text.trim();
  if (!text || text.length > MAX_NOTE_COMMAND_TEXT) return null;
  if (data.near !== undefined && data.point !== undefined) return null;
  if (data.point !== undefined) {
    const point = parsePoint(data.point);
    return point ? { text, point } : null;
  }
  if (data.near === undefined) return { text };
  const near = parseNear(data.near);
  return near ? { text, near } : null;
}
