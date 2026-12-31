// Whether two colours are the same one, for comparing how two things look (sameValue.ts). Stricter than `sameColor`,
// which asks whether an edit took: two greys of a palette differ by less than the eye sees, and are still the wrong
// grey. Only what a notation itself rounds away is allowed. Pure.

import { parseWide } from './colors.ts';

/** How far apart a channel may be, of 255: a palette's oklch() against its own hex, or two of one notation. */
const BETWEEN_NOTATIONS = 1;
const WITHIN_ONE = 0.01;
/** Half a step of an alpha kept in 8 bits. */
const ALPHA = 0.002;

/** The notation of a colour; one for all that hold whole channels of sRGB, and one for each space of `color()`. */
function notationOf(value: string): string {
  const [, name = '', space = ''] = /^([a-z]+)\((?:\s*([a-z][a-z\d-]*)\s)?/.exec(value) ?? [];
  if (!name || name.startsWith('rgb')) return 'rgb';
  return name === 'color' ? `color ${space}` : name.replace(/^hsla$/, 'hsl');
}

/**
 * Whether two colours are one. One outside sRGB is never one inside it: a screen that can shows it stronger. Of a
 * notation that isn't read, only one written the same is the same.
 */
export function sameDrawnColor(a: string, b: string): boolean {
  const [one, other] = [a.trim().toLowerCase(), b.trim().toLowerCase()];
  if (one === other) return true;
  const [x, y] = [parseWide(one), parseWide(other)];
  if (!x || !y || Math.abs(x.a - y.a) > ALPHA) return false;
  if (x.a <= ALPHA && y.a <= ALPHA) return true;
  const slack = notationOf(one) === notationOf(other) ? WITHIN_ONE : BETWEEN_NOTATIONS;
  return [x.r - y.r, x.g - y.g, x.b - y.b].every((d) => Math.abs(d) <= slack);
}
