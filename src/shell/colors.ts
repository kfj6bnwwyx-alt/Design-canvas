// Colours as the panel and verification need them: browsers report rgb() for
// most but oklch() and friends for a modern palette, so comparing or showing a
// colour means reading all of those.

import {
  inGamut,
  type Linear,
  labToRgb,
  lchToLab,
  linearToByte,
  linearToWide,
  oklabToRgb,
  p3ToRgb,
  rgbToOklab,
  round,
  toLinear,
} from './colorSpaces.ts';

/** sRGB channels 0–255 (not rounded), alpha 0–1. */
interface Srgb {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** A plain CSS number; NaN for anything more, which `parseFloat` would read the start of. */
function numberOf(text: string): number {
  return /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

/** A channel's number: `none` counts as 0, a percent scales to `whole`; NaN for what is missing or no number. */
function channel(text = '', whole: number): number {
  if (text === 'none') return 0;
  return text.endsWith('%') ? (numberOf(text.slice(0, -1)) / 100) * whole : numberOf(text);
}

/** What one of each angle unit is in degrees. */
const DEGREES: Record<string, number> = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 };

/** A hue in degrees, in any unit of angle; a bare number is degrees. */
function hueOf(text = ''): number {
  if (text === 'none') return 0;
  const [, number, unit] = /^(.*?)(deg|grad|rad|turn)?$/.exec(text) as RegExpExecArray;
  return numberOf(number) * (unit ? DEGREES[unit] : 1);
}

const alphaOf = (text: string | undefined): number => (text === undefined ? 1 : channel(text, 1));

/** `name(a b c / d)` or `name(a, b, c, d)`: the function's name and its arguments. */
function functional(value: string): { name: string; args: string[] } | null {
  const m = /^([a-z-]+)\(([^()]*)\)$/.exec(value);
  return m ? { name: m[1], args: m[2].split(/[\s,/]+/).filter(Boolean) } : null;
}

/**
 * A colour as it is written: the sRGB channels (0–255) of a form that can't go beyond sRGB, else linear sRGB, unclipped,
 * which a vivid colour puts outside 0 to 1.
 */
type Read = { bytes: Linear; a: number } | { linear: Linear; a: number };

const wide = (linear: Linear, alpha: string | undefined): Read => ({ linear, a: alphaOf(alpha) });

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** `hsl()` as sRGB: hue in degrees, saturation and lightness 0–100. */
function fromHsl(h: number, s: number, l: number, alpha: string | undefined): { bytes: Linear; a: number } {
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + (((h % 360) + 360) % 360) / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const at = (n: number) => (light - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return { bytes: [at(0), at(8), at(4)], a: alphaOf(alpha) };
}

/** `hwb()` as sRGB: hue in degrees, whiteness and blackness 0–100, scaled down together when they pass 100. */
function fromHwb(h: number, w: number, k: number, alpha: string | undefined): Read {
  const white = Math.max(0, w) / 100;
  const black = Math.max(0, k) / 100;
  const sum = white + black;
  const pure = fromHsl(h, 100, 50, alpha);
  const mix = (c: number) => (sum >= 1 ? (white / sum) * 255 : c * (1 - sum) + white * 255);
  return { bytes: pure.bytes.map(mix) as Linear, a: pure.a };
}

/** The `color()` spaces read, from their channels. */
const SPACES: Record<string, (r: number, g: number, b: number) => Linear> = {
  srgb: (r, g, b) => [toLinear(r), toLinear(g), toLinear(b)],
  'srgb-linear': (r, g, b) => [r, g, b],
  'display-p3': (r, g, b) => p3ToRgb(toLinear(r), toLinear(g), toLinear(b)),
};

/** Each colour function a browser reports, or that's common enough to be typed. */
const READERS: Record<string, (args: string[]) => Read | null> = {
  rgb: ([r, g, b, a]) => ({ bytes: [channel(r, 255), channel(g, 255), channel(b, 255)], a: alphaOf(a) }),
  oklab: ([l, a, b, alpha]) => wide(oklabToRgb(channel(l, 1), channel(a, 0.4), channel(b, 0.4)), alpha),
  oklch: ([l, c, h, alpha]) => {
    const [a, b] = lchToLab(channel(c, 0.4), toRadians(hueOf(h)));
    return wide(oklabToRgb(channel(l, 1), a, b), alpha);
  },
  lab: ([l, a, b, alpha]) => wide(labToRgb(channel(l, 100), channel(a, 125), channel(b, 125)), alpha),
  lch: ([l, c, h, alpha]) => {
    const [a, b] = lchToLab(channel(c, 150), toRadians(hueOf(h)));
    return wide(labToRgb(channel(l, 100), a, b), alpha);
  },
  hwb: ([h, w, k, a]) => {
    // Past 100% of white and black together the hue goes unused, so one that is no number is refused here.
    const hue = hueOf(h);
    return Number.isFinite(hue) ? fromHwb(hue, channel(w, 100), channel(k, 100), a) : null;
  },
  // Any other space would need its own matrix, so it reads as unknown.
  color: ([space, ...rest]) => {
    const [r, g, b] = rest.slice(0, 3).map((c) => channel(c, 1));
    return SPACES[space] ? wide(SPACES[space](r, g, b), rest[3]) : null;
  },
};
READERS.rgba = READERS.rgb;
READERS.hsl = ([h, sat, l, a]) => fromHsl(hueOf(h), channel(sat, 100), channel(l, 100), a);
READERS.hsla = READERS.hsl;

/** A hex colour's alpha byte as a browser reports it: two decimals where they say the same byte, else three. */
function byteAlpha(byte: number): number {
  const short = Math.round((byte / 255) * 100) / 100;
  return Math.round(short * 255) === byte ? short : Math.round((byte / 255) * 1000) / 1000;
}

function readHex(value: string): Read | null {
  const short = /^#([\da-f])([\da-f])([\da-f])([\da-f])?$/.exec(value);
  const long = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})([\da-f]{2})?$/.exec(value);
  const parts = long?.slice(1) ?? short?.slice(1).map((p) => p && p + p);
  if (!parts) return null;
  const [r, g, b, a] = parts.map((p) => (p ? Number.parseInt(p, 16) : undefined));
  return { bytes: [r, g, b] as Linear, a: a === undefined ? 1 : byteAlpha(a) };
}

function read(value: string): Read | null {
  const text = value.trim().toLowerCase();
  if (text === 'transparent') return { bytes: [0, 0, 0], a: 0 };
  if (text.startsWith('#')) return readHex(text);
  const fn = functional(text);
  return fn ? readFunction(fn) : null;
}

/** A function's colour, or null where it wasn't read whole: too few or too many arguments, or one that is no number. */
function readFunction({ name, args }: { name: string; args: string[] }): Read | null {
  if (args.length > (name === 'color' ? 5 : 4)) return null;
  const colour = READERS[name]?.(args) ?? null;
  if (!colour) return null;
  const channels = 'linear' in colour ? colour.linear : colour.bytes;
  return [...channels, colour.a].every(Number.isFinite) ? colour : null;
}

/** The hue an `oklch()` is written with, which a grey's channels no longer say; null for anything else. */
export function writtenHue(value: string): number | null {
  const fn = functional(value.trim().toLowerCase());
  const hue = fn?.name === 'oklch' ? hueOf(fn.args[2]) : Number.NaN;
  return Number.isFinite(hue) ? hue : null;
}

const linearOf = (c: Read): Linear => ('linear' in c ? c.linear : (c.bytes.map((b) => toLinear(b / 255)) as Linear));

const clipped = (c: Read): Srgb => {
  const [r, g, b] = 'linear' in c ? (c.linear.map(linearToByte) as Linear) : c.bytes;
  return { r, g, b, a: c.a };
};

/** A colour in sRGB, or null for what can't be read without the page (`red`, `currentcolor`, `var(--x)`, `rec2020`). */
export function parseColor(value: string): Srgb | null {
  const c = read(value);
  return c && clipped(c);
}

/**
 * A colour by sRGB's channels, or null as `parseColor`'s: under 0 or over 255 where it is outside what sRGB has, which
 * is what tells a strong colour from the hex a screen cuts it to (sameDrawnColor.ts).
 */
export function parseWide(value: string): Srgb | null {
  const c = read(value);
  if (!c) return null;
  const [r, g, b] = 'linear' in c ? (c.linear.map(linearToWide) as Linear) : c.bytes;
  return { r, g, b, a: c.a };
}

/** A colour as linear sRGB with nothing clipped off, so that a vivid one stays what it is (oklch.ts). */
export function linearColor(value: string): { linear: Linear; a: number } | null {
  const c = read(value);
  return c && { linear: linearOf(c), a: c.a };
}

/** A channel, 0–255, as two hex digits. */
export const hexByte = (n: number) =>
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

/** `#f00` and `#f00a` in full, without their alpha. */
const opaqueHex = (text: string): string => {
  const digits = text.slice(1);
  const long = digits.length < 5 ? [...digits].map((d) => d + d).join('') : digits;
  return `#${long.slice(0, 6)}`;
};

/** `name(x y z)` or `name(x, y, z)`, with the alpha where the colour isn't opaque. */
function functionAt({ name, args }: { name: string; args: string[] }, commas: boolean, alpha: number): string {
  const channels = args.slice(0, name === 'color' ? 4 : 3);
  const base = name.replace(/^(rgb|hsl)a$/, '$1');
  if (alpha >= 1) return `${base}(${channels.join(commas ? ', ' : ' ')})`;
  if (!commas) return `${base}(${channels.join(' ')} / ${alpha})`;
  return `${base}a(${[...channels, alpha].join(', ')})`;
}

/**
 * The colour at another alpha, 0–1, written as it was: its format and its numbers. Null for what can't be read without
 * the page.
 */
export function withAlpha(value: string, alpha: number): string | null {
  const text = value.trim().toLowerCase();
  if (!read(text)) return null;
  const a = round(Math.max(0, Math.min(1, alpha)), 3);
  if (text.startsWith('#')) return `${opaqueHex(text)}${a >= 1 ? '' : hexByte(a * 255)}`;
  const fn = functional(text === 'transparent' ? 'rgb(0, 0, 0)' : text);
  return fn && functionAt(fn, text.includes(',') || text === 'transparent', a);
}

/** A colour's alpha as a whole percent; 100 for what can't be read. */
export const alphaPercent = (value: string): number => Math.round((parseColor(value)?.a ?? 1) * 100);

/** Whether a computed colour shows nothing at all, as an unset background does. */
export const isTransparent = (value: string) => parseColor(value)?.a === 0;

/** How far apart two colours may be and still be one: as a screen shows them, and, past what it shows, in OKLab. */
export interface ColorSlack {
  /** A channel of 255, once both are clipped to sRGB. */
  channel: number;
  alpha: number;
  oklab: number;
}

/** Rounding to 8 bits, and a palette's oklch() against its hex, differ by this much. */
const EYE: ColorSlack = { channel: 2, alpha: 0.01, oklab: 0.01 };

const apart = (x: Read, y: Read): number => {
  const [p, q] = [rgbToOklab(linearOf(x)), rgbToOklab(linearOf(y))];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/**
 * Whether two channels' colours agree: clipped to sRGB, and, where a screen's clipping could have made one of two, as
 * they are written. A form that can't go beyond sRGB is only ever its clipped self.
 */
function sameChannels(x: Read, y: Read, slack: ColorSlack): boolean {
  const [p, q] = [clipped(x), clipped(y)];
  if (![p.r - q.r, p.g - q.g, p.b - q.b].every((d) => Math.abs(d) <= slack.channel)) return false;
  if ('bytes' in x || 'bytes' in y) return true;
  return (inGamut(x.linear) && inGamut(y.linear)) || apart(x, y) <= slack.oklab;
}

/** Whether two colours look the same; null when either can't be read without the page. */
export function sameColor(a: string, b: string, slack: ColorSlack = EYE): boolean | null {
  const x = read(a);
  const y = read(b);
  if (!x || !y) return null;
  if (Math.abs(x.a - y.a) > slack.alpha) return false;
  // Fully transparent is the same whatever its channels say.
  if (x.a <= slack.alpha) return true;
  return sameChannels(x, y, slack);
}

/** Whether two colours are one but for their alpha; false for what can't be read. */
export function sameColorButAlpha(a: string, b: string): boolean {
  const x = read(a);
  const y = read(b);
  return !!x && !!y && sameChannels(x, y, EYE);
}
