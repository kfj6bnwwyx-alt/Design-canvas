// A colour token written as a bare triplet (shadcn's `--primary: 222 47% 11%`), which a page turns into a colour with
// `hsl(var(--primary))`: shown as the colour it makes and written back in the same form.

import { lchToLab, linearToByte, rgbToHsl, rgbToLab, round } from '../model/colorSpaces.ts';
import { parseColor } from '../model/colors.ts';
import { isTriplet, type TripletFn } from '../shared/tripletColors.ts';
import { fitted, linearOf, type Oklch } from './oklch.ts';

const SPACE_ONLY: readonly TripletFn[] = ['lab', 'lch', 'hwb'];

/** The colour a triplet makes inside `fn`, as text the colour readers know; null when `fn` doesn't take it. */
export function tripletColor(fn: TripletFn, value: string): string | null {
  if (!isTriplet(value)) return null;
  // `lab()`, `lch()` and `hwb()` have no comma form.
  if (value.includes(',') && SPACE_ONLY.includes(fn)) return null;
  const text = `${fn}(${value.trim()})`;
  return parseColor(text) ? text : null;
}

type Rgb = [number, number, number];

/** A polar pair from a rectangular one: the chroma and the hue in degrees. */
const polar = (a: number, b: number): [number, number] => [
  round(Math.hypot(a, b), 4),
  round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, 2),
];

/** The colour's channels as a standard screen shows it, which `rgb()`, `hsl()` and `hwb()` can't write beyond. */
const bytesOf = (color: Oklch): Rgb => linearOf(fitted(color)).map(linearToByte) as Rgb;

/** The three numbers of a colour as each function takes them, in the way a stylesheet writes them. */
const WRITERS: Record<TripletFn, (color: Oklch, like: string) => string[]> = {
  rgb: (color) => bytesOf(color).map((n) => String(Math.round(n))),
  hsl: (color) => {
    const [h, s, l] = rgbToHsl(...bytesOf(color));
    return [String(round(h, 1)), `${round(s, 1)}%`, `${round(l, 1)}%`];
  },
  hwb: (color) => {
    const rgb = bytesOf(color);
    const [h] = rgbToHsl(...rgb);
    const white = (Math.min(...rgb) / 255) * 100;
    const black = 100 - (Math.max(...rgb) / 255) * 100;
    return [String(round(h, 1)), `${round(white, 1)}%`, `${round(black, 1)}%`];
  },
  oklab: ({ l, c, h }) => [l, ...lchToLab(c, (h * Math.PI) / 180)].map((n) => String(round(n, 4))),
  oklch: ({ l, c, h }) => [round(l, 4), round(c, 4), round(h, 2)].map(String),
  lab: (color, like) => {
    const [l, a, b] = rgbToLab(...linearOf(color));
    return [lightness(l, like), String(round(a, 2)), String(round(b, 2))];
  },
  lch: (color, like) => {
    const [l, a, b] = rgbToLab(...linearOf(color));
    return [lightness(l, like), ...polar(a, b).map((n) => String(round(n, 2)))];
  },
};

/** Lab's lightness, with a percent where the token's first number had one (0 to 100 either way). */
const lightness = (l: number, like: string): string => `${round(l, 2)}${/^[^\s,]*%/.test(like.trim()) ? '%' : ''}`;

/**
 * `color`, its alpha aside, as a triplet for `fn`, in the notation `like` has: commas when it has them. An `oklch`,
 * `oklab`, `lab` or `lch` triplet keeps a vivid colour as it is.
 */
export function writeTriplet(fn: TripletFn, color: Oklch, like: string): string {
  const comma = like.includes(',') && !SPACE_ONLY.includes(fn);
  return WRITERS[fn](color, like).join(comma ? ', ' : ' ');
}
