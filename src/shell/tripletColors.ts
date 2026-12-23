// A colour token written as a bare triplet (shadcn's `--primary: 222 47% 11%`), which a page turns into a colour with
// `hsl(var(--primary))`: shown as the colour it makes and written back in the same form.

import { isTriplet, type TripletFn } from '../shared/tripletColors.ts';
import { rgbToLab, toLinear } from './colorSpaces.ts';
import { parseColor } from './colors.ts';

const SPACE_ONLY: readonly TripletFn[] = ['lab', 'lch', 'hwb'];

/** The colour a triplet makes inside `fn`, as text the colour readers know; null when `fn` doesn't take it. */
export function tripletColor(fn: TripletFn, value: string): string | null {
  if (!isTriplet(value)) return null;
  // `lab()`, `lch()` and `hwb()` have no comma form.
  if (value.includes(',') && SPACE_ONLY.includes(fn)) return null;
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

function toOklab(r: number, g: number, b: number): [number, number, number] {
  const [lr, lg, lb] = [r, g, b].map((c) => toLinear(c / 255));
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

type Rgb = [number, number, number];

/** A polar pair from a rectangular one: the chroma and the hue in degrees. */
const polar = (a: number, b: number): [number, number] => [
  round(Math.hypot(a, b), 4),
  round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, 2),
];

/** The three numbers of a colour as each function takes them, in the way a stylesheet writes them. */
const WRITERS: Record<TripletFn, (rgb: Rgb, like: string) => string[]> = {
  rgb: (rgb) => rgb.map((n) => String(Math.max(0, Math.min(255, Math.round(n))))),
  hsl: (rgb) => {
    const [h, s, l] = toHsl(...rgb);
    return [String(round(h, 1)), `${round(s, 1)}%`, `${round(l, 1)}%`];
  },
  hwb: (rgb) => {
    const [h] = toHsl(...rgb);
    const white = (Math.min(...rgb) / 255) * 100;
    const black = 100 - (Math.max(...rgb) / 255) * 100;
    return [String(round(h, 1)), `${round(white, 1)}%`, `${round(black, 1)}%`];
  },
  oklab: (rgb) => toOklab(...rgb).map((n) => String(round(n, 4))),
  oklch: (rgb) => {
    const [l, a, b] = toOklab(...rgb);
    return [round(l, 4), ...polar(a, b)].map(String);
  },
  lab: (rgb, like) => {
    const [l, a, b] = rgbToLab(...linearOf(rgb));
    return [lightness(l, like), String(round(a, 2)), String(round(b, 2))];
  },
  lch: (rgb, like) => {
    const [l, a, b] = rgbToLab(...linearOf(rgb));
    return [lightness(l, like), ...polar(a, b).map((n) => String(round(n, 2)))];
  },
};

const linearOf = (rgb: Rgb): Rgb => rgb.map((c) => toLinear(c / 255)) as Rgb;

/** Lab's lightness, with a percent where the token's first number had one (0 to 100 either way). */
const lightness = (l: number, like: string): string => `${round(l, 2)}${/^[^\s,]*%/.test(like.trim()) ? '%' : ''}`;

/**
 * `css` (an opaque colour as the well writes it) as a triplet for `fn`, in the notation `like` has: commas when it has
 * them. Null for a colour the page's readers can't read.
 */
export function writeTriplet(fn: TripletFn, css: string, like: string): string | null {
  const c = parseColor(css);
  if (!c) return null;
  const comma = like.includes(',') && !SPACE_ONLY.includes(fn);
  return WRITERS[fn]([c.r, c.g, c.b], like).join(comma ? ', ' : ' ');
}
