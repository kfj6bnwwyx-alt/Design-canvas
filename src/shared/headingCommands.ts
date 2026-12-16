// Claude putting a heading on the board over MCP (add_heading): the request as add_note's, with a heading's own sides.

import { HEADING_SIZES, type HeadingSize, MAX_HEADING_SUB, MAX_HEADING_TEXT, oneLine } from '../shell/headings.ts';
import { isObject } from './guards.ts';
import { type PointRequest, parsePoint } from './lineCommands.ts';
import { NEAR_AND_POINT, type Near, parseNearBy } from './noteCommands.ts';

/**
 * Which side of the thing a heading goes: to its right, below it, to its LEFT (a row's name, which grows leftward away
 * from the row) or ABOVE it (clear of a screen's label). A note has only the first two.
 */
export const HEADING_SIDES = ['right', 'below', 'left', 'above'] as const;
export type HeadingSide = (typeof HEADING_SIDES)[number];

/** What a heading is put beside: a screen, a note or a document's card, as a note's is. */
export type HeadingNear = Near<HeadingSide>;

export interface AddHeadingRequest {
  text: string;
  sub?: string;
  size?: HeadingSize;
  near?: HeadingNear;
  /** Or a spot of open canvas, as add_note's: the heading's top left goes there. */
  point?: PointRequest;
}

export { NEAR_AND_POINT };

export const parseHeadingNear = (v: unknown): HeadingNear | null => parseNearBy(v, HEADING_SIDES);

/** One line within a limit, or null: '' when absent and `required` is off, and null for what is too long or not text. */
function line(v: unknown, max: number): string | null {
  if (typeof v !== 'string' || v.trim().length > max) return null;
  return oneLine(v, max);
}

/** A request from untrusted JSON, or null when it says nothing a heading could. Text and its second line are one line. */
export function parseAddHeading(data: unknown): AddHeadingRequest | null {
  if (!isObject(data)) return null;
  const text = line(data.text, MAX_HEADING_TEXT);
  const sub = data.sub === undefined ? '' : line(data.sub, MAX_HEADING_SUB);
  if (!text || sub === null) return null;
  if (data.size !== undefined && !HEADING_SIZES.includes(data.size as HeadingSize)) return null;
  if (data.near !== undefined && data.point !== undefined) return null;
  const more = { ...(sub && { sub }), ...(data.size !== undefined && { size: data.size as HeadingSize }) };
  if (data.point !== undefined) {
    const point = parsePoint(data.point);
    return point ? { text, ...more, point } : null;
  }
  if (data.near === undefined) return { text, ...more };
  const near = parseHeadingNear(data.near);
  return near ? { text, ...more, near } : null;
}
