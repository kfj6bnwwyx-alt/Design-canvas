// Claude drawing and removing lines on the board over MCP (draw_line, remove_line).

import { isDocSlug } from './docs.ts';
import { MAX_SELECTOR } from './elementRef.ts';
import { isObject } from './guards.ts';
import { isPath } from './paths.ts';

/**
 * A spot of open canvas, as an offset in board units from the top left of a screen: negative or past the screen's
 * size is outside it. It stays where it is when the screen moves.
 */
export interface PointRequest {
  page: string;
  device?: string;
  x: number;
  y: number;
}

/** As far from a screen's corner as a point may be asked for. */
export const MAX_POINT_OFFSET = 100_000;

/** One end, by what it's on: a screen (or an element in its page), a note or a document, or a spot of open canvas. */
export type LineEndRequest =
  | { page: string; device?: string; selector?: string }
  | { note: string }
  | { doc: string }
  | { point: PointRequest };

export const LINE_ARROWS = ['none', 'end', 'both'] as const;
export const MAX_LABEL = 200;

export interface DrawLineRequest {
  from: LineEndRequest;
  to: LineEndRequest;
  label?: string;
  arrow?: (typeof LINE_ARROWS)[number];
  dash?: boolean;
}

export interface RemoveLineRequest {
  id: string;
}

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

const offset = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= MAX_POINT_OFFSET;

export function parsePoint(v: unknown): PointRequest | null {
  if (!isObject(v) || !isPath(v.page) || !offset(v.x) || !offset(v.y)) return null;
  return { page: v.page, ...(text(v.device, 64) && { device: v.device }), x: v.x, y: v.y };
}

function parseEnd(v: unknown): LineEndRequest | null {
  if (!isObject(v)) return null;
  if (v.point !== undefined) {
    const point = parsePoint(v.point);
    return point && { point };
  }
  if (text(v.note, 64)) return { note: v.note };
  if (isDocSlug(v.doc)) return { doc: v.doc };
  if (!isPath(v.page)) return null;
  return {
    page: v.page,
    ...(text(v.device, 64) && { device: v.device }),
    ...(text(v.selector, MAX_SELECTOR) && { selector: v.selector }),
  };
}

export function parseDrawLine(data: unknown): DrawLineRequest | null {
  if (!isObject(data)) return null;
  const from = parseEnd(data.from);
  const to = parseEnd(data.to);
  if (!from || !to) return null;
  const arrow = LINE_ARROWS.find((a) => a === data.arrow);
  return {
    from,
    to,
    ...(text(data.label, MAX_LABEL) && { label: data.label }),
    ...(arrow && { arrow }),
    ...(typeof data.dash === 'boolean' && { dash: data.dash }),
  };
}

export function parseRemoveLine(data: unknown): RemoveLineRequest | null {
  return isObject(data) && text(data.id, 64) ? { id: data.id } : null;
}
