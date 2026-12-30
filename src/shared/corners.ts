// A `border-radius` of up to four parts, one for each corner, in CSS's own order.

import { splitParts } from './valueParts.ts';

export const CORNERS = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
] as const;

export type Corner = (typeof CORNERS)[number];

/** Top left, top right, bottom right, bottom left. */
export type Four = [string, string, string, string];

/** The value's four corners; null for oval ones (a `/`), for nothing, and for more than four parts. */
export function cornersOf(value: string): Four | null {
  const parts = splitParts(value);
  if (parts.length < 1 || parts.length > 4) return null;
  const [topLeft, topRight = topLeft, bottomRight = topLeft, bottomLeft = topRight] = parts;
  return [topLeft, topRight, bottomRight, bottomLeft];
}

/** Four corners as one value in the shortest form, as Chrome reports it. */
export function joinCorners([topLeft, topRight, bottomRight, bottomLeft]: Four): string {
  if (bottomLeft !== topRight) return [topLeft, topRight, bottomRight, bottomLeft].join(' ');
  if (bottomRight !== topLeft) return [topLeft, topRight, bottomRight].join(' ');
  return topRight === topLeft ? topLeft : `${topLeft} ${topRight}`;
}
