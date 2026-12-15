// A colour token written as a bare triplet (shadcn's `--primary: 222 47% 11%`), which a page turns into a colour with
// `hsl(var(--primary))`: shown as the colour it makes and written back in the same form.

import { isTriplet, type TripletFn } from '../shared/tripletColors.ts';
import { parseColor } from './colors.ts';

/** The colour a triplet makes inside `fn`, as text the colour readers know; null when `fn` doesn't take it. */
export function tripletColor(fn: TripletFn, value: string): string | null {
  if (!isTriplet(value)) return null;
  const text = `${fn}(${value.trim()})`;
  return parseColor(text) ? text : null;
}

const round = (n: number, places: number): number => {
  const k = 10 ** places;
  return Math.round(n * k) / k;
};

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const [x, y, z] = [r, g, b].map((n) => n / 255);
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === x ? ((y - z) / d) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return [(h * 60 + 360) % 360, s * 100, l * 100];
}

const linear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

function toOklab(r: number, g: number, b: number): [number, number, number] {
  const [lr, lg, lb] = [r, g, b].map(linear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** The three numbers of `color` as `fn` takes them, in the way a stylesheet writes them. */
function parts(fn: TripletFn, r: number, g: number, b: number): string[] {
  if (fn === 'rgb') return [r, g, b].map((n) => String(Math.max(0, Math.min(255, Math.round(n)))));
  if (fn === 'hsl') {
    const [h, s, l] = toHsl(r, g, b);
    return [String(round(h, 1)), `${round(s, 1)}%`, `${round(l, 1)}%`];
  }
  const [l, a, bb] = toOklab(r, g, b);
  if (fn === 'oklab') return [round(l, 4), round(a, 4), round(bb, 4)].map(String);
  const hue = (Math.atan2(bb, a) * 180) / Math.PI;
  return [round(l, 4), round(Math.hypot(a, bb), 4), round((hue + 360) % 360, 2)].map(String);
}

/**
 * `css` (an opaque colour as the well writes it) as a triplet for `fn`, in the notation `like` has: commas when it has
 * them. Null for a colour the page's readers can't read.
 */
export function writeTriplet(fn: TripletFn, css: string, like: string): string | null {
  const c = parseColor(css);
  if (!c) return null;
  return parts(fn, c.r, c.g, c.b).join(like.includes(',') ? ', ' : ' ');
}
