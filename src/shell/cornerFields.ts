// What the radius fields work out (SPEC.md, "A radius per corner"): the whole value a change to one corner makes, when a
// radius has to be read corner by corner, and whether an element's four fields show.

import { CORNERS, type Corner, cornersOf, joinCorners } from '../shared/corners.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

/** The whole new value of a radius with one corner set; every other corner keeps the token it comes from. */
export function withCorner(
  { styles, tokens, cornerTokens }: Pick<ElementSnapshot, 'styles' | 'tokens' | 'cornerTokens'>,
  corner: Corner,
  css: string,
): string {
  const was = cornersOf(styles['border-radius']);
  const next = CORNERS.map((c, i) => {
    if (c === corner) return css;
    const token = cornerTokens?.[c] ?? tokens?.['border-radius'];
    return token ? `var(${token})` : (was?.[i] ?? css);
  });
  return joinCorners(next as [string, string, string, string]);
}

/** Whether the corners differ, so that no one value says what they are. */
export const isMixed = (value: string): boolean => new Set(cornersOf(value) ?? []).size > 1;

/** An oval corner (`20px / 10px`), which no field here writes. */
export const isOval = (value: string): boolean => value.includes('/');

export interface CornersOpen {
  /** The element this is said of. */
  id: string;
  mixed: boolean;
  open: boolean;
}

/**
 * Whether an element's four fields show: from the start for a mixed radius, and as a radius becomes mixed. Once shown
 * they stay until another element is picked, or the person closes them. The same object where nothing has changed.
 */
export function cornersOpen(prev: CornersOpen | null, id: string, mixed: boolean): CornersOpen {
  if (prev?.id !== id) return { id, mixed, open: mixed };
  if (prev.mixed === mixed) return prev;
  return { id, mixed, open: prev.open || mixed };
}
