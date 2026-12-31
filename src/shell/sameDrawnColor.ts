// Whether two colours are the same one, for comparing how two things look (sameValue.ts). Stricter than `sameColor`,
// which asks whether an edit took: two greys of a palette differ by less than the eye sees, and are still the wrong
// grey. Only what a notation itself rounds away is allowed. Pure.

import { parseWide } from '../model/colors.ts';

/**
 * How far apart a channel may be, of 255: a palette's oklch() against its own hex, which is a rounding (0.53 at most in
 * Tailwind's), where at 1 the next grey would do as well; and two of one notation.
 */
const BETWEEN_NOTATIONS = 0.6;
const WITHIN_ONE = 0.01;
/** How far a channel is outside sRGB's 0 to 255 for a wide-gamut screen to show it. */
const WIDE = 1;
/** Half a step of an alpha kept in 8 bits. */
const ALPHA = 0.002;

/** The notation of a colour; one for all that hold whole channels of sRGB, and one for each space of `color()`. */
function notationOf(value: string): string {
  const [, name = '', space = ''] = /^([a-z]+)\((?:\s*([a-z][a-z\d-]*)\s)?/.exec(value) ?? [];
  if (!name || name.startsWith('rgb')) return 'rgb';
  return name === 'color' ? `color ${space}` : name.replace(/^hsla$/, 'hsl');
}

type Channels = [number, number, number];

const cut = (channels: Channels): Channels => channels.map((n) => Math.max(0, Math.min(255, n))) as Channels;
const isWithin = (a: Channels, b: Channels, slack: number): boolean => a.every((n, i) => Math.abs(n - b[i]) <= slack);
/** Whether a colour is outside sRGB by enough for a screen that can to show it stronger. */
const isWide = (channels: Channels): boolean => !isWithin(channels, cut(channels), WIDE);

/**
 * Whether two colours are one. `stronger`: one is outside sRGB and the other is what an sRGB screen paints of it,
 * written as hex or `rgb()`, which can't say more; on a wide-gamut screen the first is stronger. Two that could both
 * say it are compared as they are. Of a notation that isn't read, only one written the same is the same.
 */
export function sameDrawnColor(a: string, b: string): boolean | 'stronger' {
  const [one, other] = [a.trim().toLowerCase(), b.trim().toLowerCase()];
  if (one === other) return true;
  const [x, y] = [parseWide(one), parseWide(other)];
  if (!x || !y || Math.abs(x.a - y.a) > ALPHA) return false;
  if (x.a <= ALPHA && y.a <= ALPHA) return true;
  const [m, n]: Channels[] = [
    [x.r, x.g, x.b],
    [y.r, y.g, y.b],
  ];
  const [from, to] = [notationOf(one), notationOf(other)];
  if (from === to) return isWithin(m, n, WITHIN_ONE);
  if (from !== 'rgb' && to !== 'rgb') return isWithin(m, n, BETWEEN_NOTATIONS);
  // Cut for one that is a hair outside too, which its own hex would be told from otherwise; that is nothing to see.
  return isWithin(cut(m), cut(n), BETWEEN_NOTATIONS) && (isWide(m) || isWide(n) ? 'stronger' : true);
}
