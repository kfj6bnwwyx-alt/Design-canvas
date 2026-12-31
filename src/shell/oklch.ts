// A colour as OKLCH with nothing clipped off: what a colour is picked as (SPEC.md, "The colour picker"), and what tells
// two vivid colours apart.

import { inGamut, type Linear, lchToLab, oklabToRgb, rgbToOklab } from '../model/colorSpaces.ts';
import { linearColor, writtenHue } from '../model/colors.ts';

export interface Oklch {
  /** Lightness, 0 to 1. */
  l: number;
  /** Chroma, 0 for a grey; a standard screen shows up to about 0.32. */
  c: number;
  /** Hue in degrees; a grey has none, so the one it was written with, else 0. */
  h: number;
  /** Alpha, 0 to 1. */
  a: number;
}

/** Less chroma than this is what the sums leave of a grey. */
const GREY = 0.00005;

/** A colour as OKLCH; null for what can't be read without the page. */
export function toOklch(value: string): Oklch | null {
  const read = linearColor(value);
  if (!read) return null;
  const [l, a, b] = rgbToOklab(read.linear);
  const c = Math.hypot(a, b);
  if (c < GREY) return { l, c: 0, h: writtenHue(value) ?? 0, a: read.a };
  return { l, c, h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, a: read.a };
}

/** A colour as linear sRGB, outside 0 to 1 where a standard screen can't show it. */
export function linearOf({ l, c, h }: Oklch): Linear {
  const [a, b] = lchToLab(c, (h * Math.PI) / 180);
  return oklabToRgb(l, a, b);
}

export const inSrgb = (color: Oklch): boolean => inGamut(linearOf(color));

/** The same lightness and hue with chroma brought down until a standard screen shows it. */
export function fitted(color: Oklch): Oklch {
  if (inSrgb(color)) return color;
  let low = 0;
  let high = color.c;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (inSrgb({ ...color, c: mid })) low = mid;
    else high = mid;
  }
  return { ...color, c: low };
}
