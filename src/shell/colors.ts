// Colours as the panel and verification need them: browsers report rgb() for
// most but oklch() and friends for a modern palette, so comparing or showing a
// colour means reading all of those.

import { type Linear, labToRgb, lchToLab, linearToWide, oklabToRgb, p3ToRgb, toLinear } from './colorSpaces.ts';

/** sRGB channels 0–255 (not rounded), alpha 0–1. */
interface Srgb {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** A channel's number: `none` counts as 0, a percent scales to `whole`. */
function channel(text: string, whole: number): number {
  if (text === 'none') return 0;
  return text.endsWith('%') ? (Number.parseFloat(text) / 100) * whole : Number.parseFloat(text);
}

/** `name(a b c / d)` or `name(a, b, c, d)`: the function's name and its arguments. */
function functional(value: string): { name: string; args: string[] } | null {
  const m = /^([a-z-]+)\(([^()]*)\)$/.exec(value);
  return m ? { name: m[1], args: m[2].split(/[\s,/]+/).filter(Boolean) } : null;
}

const fromLinear = ([r, g, b]: Linear, alpha: string | undefined): Srgb => ({
  r: linearToWide(r),
  g: linearToWide(g),
  b: linearToWide(b),
  a: alpha === undefined ? 1 : channel(alpha, 1),
});

const fromSrgbFractions = (r: number, g: number, b: number, alpha: string | undefined): Srgb => ({
  r: r * 255,
  g: g * 255,
  b: b * 255,
  a: alpha === undefined ? 1 : channel(alpha, 1),
});

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** `hsl()` as sRGB: hue in degrees, saturation and lightness 0–100. */
function fromHsl(h: number, s: number, l: number, alpha: string | undefined): Srgb {
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + (((h % 360) + 360) % 360) / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const at = (n: number) => (light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return { r: at(0), g: at(8), b: at(4), a: alpha === undefined ? 1 : channel(alpha, 1) };
}

/** `hwb()` as sRGB: hue in degrees, whiteness and blackness 0–100, scaled down together when they pass 100. */
function fromHwb(h: number, w: number, k: number, alpha: string | undefined): Srgb {
  const white = Math.max(0, w) / 100;
  const black = Math.max(0, k) / 100;
  const sum = white + black;
  const pure = fromHsl(h, 100, 50, alpha);
  const mix = (c: number) => (sum >= 1 ? (white / sum) * 255 : c * (1 - sum) + white * 255);
  return { r: mix(pure.r), g: mix(pure.g), b: mix(pure.b), a: pure.a };
}

/** The `color()` spaces read, from their channels. */
const SPACES: Record<string, (r: number, g: number, b: number) => Linear> = {
  'srgb-linear': (r, g, b) => [r, g, b],
  'display-p3': (r, g, b) => p3ToRgb(toLinear(r), toLinear(g), toLinear(b)),
};

/** Each colour function a browser reports, or that's common enough to be typed. */
const READERS: Record<string, (args: string[]) => Srgb | null> = {
  rgb: ([r, g, b, a]) => ({
    r: channel(r, 255),
    g: channel(g, 255),
    b: channel(b, 255),
    a: a === undefined ? 1 : channel(a, 1),
  }),
  oklab: ([l, a, b, alpha]) => fromLinear(oklabToRgb(channel(l, 1), channel(a, 0.4), channel(b, 0.4)), alpha),
  oklch: ([l, c, h, alpha]) => {
    const [a, b] = lchToLab(channel(c, 0.4), toRadians(channel(h, 360)));
    return fromLinear(oklabToRgb(channel(l, 1), a, b), alpha);
  },
  lab: ([l, a, b, alpha]) => fromLinear(labToRgb(channel(l, 100), channel(a, 125), channel(b, 125)), alpha),
  lch: ([l, c, h, alpha]) => {
    const [a, b] = lchToLab(channel(c, 150), toRadians(channel(h, 360)));
    return fromLinear(labToRgb(channel(l, 100), a, b), alpha);
  },
  hwb: ([h, w, k, a]) => fromHwb(channel(h, 360), channel(w, 100), channel(k, 100), a),
  // Any other space would need its own matrix, so it reads as unknown.
  color: ([space, ...rest]) => {
    const [r, g, b] = rest.slice(0, 3).map((c) => channel(c, 1));
    if (space === 'srgb') return fromSrgbFractions(r, g, b, rest[3]);
    return SPACES[space] ? fromLinear(SPACES[space](r, g, b), rest[3]) : null;
  },
};
READERS.rgba = READERS.rgb;
READERS.hsl = ([h, sat, l, a]) => fromHsl(channel(h, 360), channel(sat, 100), channel(l, 100), a);
READERS.hsla = READERS.hsl;

function readHex(value: string): Srgb | null {
  const short = /^#([\da-f])([\da-f])([\da-f])([\da-f])?$/.exec(value);
  const long = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})([\da-f]{2})?$/.exec(value);
  const parts = long?.slice(1) ?? short?.slice(1).map((p) => p && p + p);
  if (!parts) return null;
  const [r, g, b, a] = parts.map((p) => (p ? Number.parseInt(p, 16) : undefined));
  return { r: r as number, g: g as number, b: b as number, a: a === undefined ? 1 : a / 255 };
}

/** A colour by sRGB's channels, or null as `parseColor`'s: under 0 or over 255 where it is outside what sRGB has. */
export function parseWide(value: string): Srgb | null {
  const text = value.trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (text.startsWith('#')) return readHex(text);
  const fn = functional(text);
  return fn ? (READERS[fn.name]?.(fn.args) ?? null) : null;
}

const clipped = (channel: number) => Math.max(0, Math.min(255, channel));

/** A colour in sRGB, a wider one clipped to it, or null for what can't be read without the page (`red`, `var(--x)`). */
export function parseColor(value: string): Srgb | null {
  const c = parseWide(value);
  return c && { r: clipped(c.r), g: clipped(c.g), b: clipped(c.b), a: c.a };
}

const hexByte = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');

/** `#rrggbb` for a colour well, which has no alpha: this is for showing a colour, never for writing it back. */
export function wellHex(value: string): string | null {
  const c = parseColor(value);
  return c && `#${hexByte(c.r)}${hexByte(c.g)}${hexByte(c.b)}`;
}

/**
 * A computed `rgb()` or `rgba()` written compactly and whole: `#1f6feb`, or
 * `rgba(0,0,0,0.5)` when it has alpha, which hex would only approximate. Null
 * for anything else, which is better kept as it was written (`oklch()` may
 * not fit in sRGB).
 */
export function compactRgb(value: string): string | null {
  const text = value.trim();
  if (!/^rgba?\(/.test(text)) return null;
  const c = parseColor(text);
  if (!c) return null;
  return c.a >= 1
    ? `#${hexByte(c.r)}${hexByte(c.g)}${hexByte(c.b)}`
    : `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${c.a})`;
}

/** A colour a browser would report: `rgb(1, 2, 3)` when opaque, `rgba(1, 2, 3, 0.5)` when not. */
function rgbText({ r, g, b, a }: Srgb): string {
  const [x, y, z] = [r, g, b].map((n) => Math.max(0, Math.min(255, Math.round(n))));
  const alpha = Math.round(Math.max(0, Math.min(1, a)) * 100) / 100;
  return alpha >= 1 ? `rgb(${x}, ${y}, ${z})` : `rgba(${x}, ${y}, ${z}, ${alpha})`;
}

/** The colour at another alpha, 0–1; null for what can't be read without the page. */
export function withAlpha(value: string, alpha: number): string | null {
  const c = parseColor(value);
  return c && rgbText({ ...c, a: alpha });
}

/** A colour's alpha as a whole percent; 100 for what can't be read. */
export const alphaPercent = (value: string): number => Math.round((parseColor(value)?.a ?? 1) * 100);

/**
 * What picking `hex` in the well makes of a property that has `current`: the
 * pick keeps the alpha it had, except over nothing at all (alpha 0), where an
 * invisible pick would show nothing.
 */
export function pickedColor(hex: string, current: string): string {
  const alpha = parseColor(current)?.a ?? 1;
  return withAlpha(hex, alpha > 0 ? alpha : 1) ?? hexToRgb(hex);
}

/** `#010203` as `rgb(1, 2, 3)`, which is how a browser reports it. */
export function hexToRgb(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

/** Whether a computed colour shows nothing at all, as an unset background does. */
export const isTransparent = (value: string) => parseColor(value)?.a === 0;

/** How far apart a channel may be: rounding to 8 bits, and a palette's oklch() against its hex, differ by this much. */
const CHANNEL_SLACK = 2;
const ALPHA_SLACK = 0.01;

/** Whether two colours look the same in sRGB; null when either can't be read without the page. */
export function sameColor(a: string, b: string): boolean | null {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return null;
  if (Math.abs(x.a - y.a) > ALPHA_SLACK) return false;
  // Fully transparent is the same whatever its channels say.
  if (x.a <= ALPHA_SLACK) return true;
  return [x.r - y.r, x.g - y.g, x.b - y.b].every((d) => Math.abs(d) <= CHANNEL_SLACK);
}
