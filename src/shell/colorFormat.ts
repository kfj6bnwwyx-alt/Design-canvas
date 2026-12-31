// A colour written in a format, and which format a colour is written in (SPEC.md, "The colour picker"): every pick and
// typed colour goes through `writeColor`, so a change keeps the format the colour had.

import { linearToByte, rgbToHsl, round } from '../model/colorSpaces.ts';
import { hexByte, parseColor, withAlpha } from '../model/colors.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { fitted, linearOf, type Oklch, toOklch } from './oklch.ts';

export type ColorFormat = 'oklch' | 'hex' | 'rgb' | 'hsl';

const FORMATS: [RegExp, ColorFormat][] = [
  [/^(oklch|oklab|lab|lch|color)\(/, 'oklch'],
  [/^rgba?\(/, 'rgb'],
  [/^(hsla?|hwb)\(/, 'hsl'],
];

/** The format a colour is written in: `hex` for hex, a name, or anything unread. */
export function formatOf(value: string): ColorFormat {
  const text = value.trim().toLowerCase();
  return FORMATS.find(([form]) => form.test(text))?.[1] ?? 'hex';
}

/** The prefix of the arbitrary class that writes a colour property. */
const CLASS_PREFIX: Partial<Record<StyleProp, string>> = {
  'background-color': 'bg',
  color: 'text',
  'border-color': 'border',
};

/** The colour in the element's last `bg-[…]`, `text-[…]` or `border-[…]` with no variant, as CSS. */
export function writtenColor(prop: StyleProp, classes: string): string | undefined {
  const prefix = CLASS_PREFIX[prop];
  if (!prefix) return undefined;
  const form = new RegExp(`^!?${prefix}-\\[([^\\]]+)\\](?:/.+)?!?$`);
  const written = classes
    .split(/\s+/)
    .map((cls) => form.exec(cls)?.[1].replace(/_/g, ' '))
    .filter((css) => css !== undefined && parseColor(css) !== null);
  return written.at(-1);
}

/**
 * A token's or class's text as what says how a colour is written: only where it is a colour by itself. A `color-mix()`,
 * a `var()` or a bare triplet says nothing, and would read as hex, which clips a vivid colour.
 */
export const colorSource = (text: string | undefined): string | undefined =>
  text !== undefined && parseColor(text) ? text : undefined;

/**
 * The format of an element's colour: its token's, else its own class's, else the computed value's. A computed `rgb()`
 * says nothing, since a browser reports hex and `hsl()` that way, and the field shows it as hex.
 */
export function elementFormat(computed: string, token?: string, written?: string): ColorFormat {
  const source = token ?? written;
  if (source !== undefined) return formatOf(source);
  const format = formatOf(computed);
  return format === 'rgb' ? 'hex' : format;
}

/** Whether the text a colour replaces wrote its lightness as a percent. */
const percentLightness = (like: string): boolean => /^(ok)?(lab|lch)\(\s*[\d.]+%/i.test(like.trim());

function oklchText({ l, c, h, a }: Oklch, like: string): string {
  const lightness = percentLightness(like) ? `${round(l * 100, 2)}%` : String(round(l, 4));
  const alpha = a < 1 ? ` / ${round(a, 3)}` : '';
  return `oklch(${lightness} ${round(c, 4)} ${round(h, 2)}${alpha})`;
}

type Written = (bytes: [number, number, number], a: number, like: string) => string;

/** The formats that can't go beyond sRGB, from a colour's channels. */
const SRGB: Record<Exclude<ColorFormat, 'oklch'>, Written> = {
  hex: (bytes, a) => `#${bytes.map(hexByte).join('')}${a < 1 ? hexByte(a * 255) : ''}`,
  rgb: (bytes, a) => {
    const channels = bytes.map(Math.round);
    return a < 1 ? `rgba(${[...channels, round(a, 3)].join(', ')})` : `rgb(${channels.join(', ')})`;
  },
  hsl: (bytes, a, like) => {
    const [h, s, l] = rgbToHsl(...bytes);
    const parts = [String(round(h, 1)), `${round(s, 1)}%`, `${round(l, 1)}%`];
    if (!like.includes(',')) return `hsl(${parts.join(' ')}${a < 1 ? ` / ${round(a, 3)}` : ''})`;
    return a < 1 ? `hsla(${[...parts, round(a, 3)].join(', ')})` : `hsl(${parts.join(', ')})`;
  },
};

/**
 * A colour written in `format`. `like` is the text it replaces, for a percent lightness and for `hsl()` with commas.
 * Every format but `oklch` writes the colour brought into sRGB.
 */
export function writeColor(color: Oklch, format: ColorFormat, like = ''): string {
  if (format === 'oklch') return oklchText(color, like);
  const bytes = linearOf(fitted(color)).map(linearToByte) as [number, number, number];
  return SRGB[format](bytes, color.a, like);
}

/**
 * A field's colour at another alpha, written in the field's format: its own numbers where the value is already in it,
 * else converted (a computed `rgb()` of a field that reads hex).
 */
export function withAlphaAs(value: string, alpha: number, format: ColorFormat, like?: string): string {
  const color = formatOf(value) === format ? null : toOklch(value);
  if (!color) return withAlpha(value, alpha) ?? value;
  return writeColor({ ...color, a: alpha }, format, like);
}
