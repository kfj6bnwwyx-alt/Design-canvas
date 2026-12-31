// What the radius fields work out (SPEC.md, "A radius per corner"): the whole value a change to one corner makes, when a
// radius has to be read corner by corner, and whether an element's four fields show.

import { CORNERS, type Corner, cornersOf, joinCorners } from '../shared/corners.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

/** A radius at or past this is as round as it gets. */
export const FULL = 9999;

/** A copied radius this round (`rounded-full`, which a browser reports as `3.35544e+07px`), as CSS that reads. */
const plain = (css: string): string => (css.endsWith('px') && Number.parseFloat(css) >= FULL ? `${FULL}px` : css);

/**
 * The token one corner comes from: its own, or the whole radius's. A mixed radius from one token is a token that
 * holds several values (`8px 8px 0 0`), which is no corner's: `var()` of it in one place would be four values there.
 */
export function cornerToken(
  { styles, tokens, cornerTokens }: Pick<ElementSnapshot, 'styles' | 'tokens' | 'cornerTokens'>,
  corner: Corner,
): string | undefined {
  return cornerTokens?.[corner] ?? (isMixed(styles['border-radius']) ? undefined : tokens?.['border-radius']);
}

/** The whole new value of a radius with one corner set; every other corner keeps the token it comes from. */
export function withCorner(
  el: Pick<ElementSnapshot, 'styles' | 'tokens' | 'cornerTokens'>,
  corner: Corner,
  css: string,
): string {
  const was = cornersOf(el.styles['border-radius']);
  const next = CORNERS.map((c, i) => {
    if (c === corner) return css;
    const token = cornerToken(el, c);
    return token ? `var(${token})` : plain(was?.[i] ?? css);
  });
  return joinCorners(next as [string, string, string, string]);
}

/** Whether the corners differ, so that no one value says what they are. */
export const isMixed = (value: string): boolean => new Set(cornersOf(value) ?? []).size > 1;

/** An oval corner (`20px / 10px`), which no field here writes; a `/` inside `calc()` is no such thing. */
export const isOval = (value: string): boolean => value.includes('/') && cornersOf(value) === null;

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
