// What each slider of the colour picker is drawn with: the colours it would give, and, for chroma, where a standard
// screen stops.

import { round } from '../model/colorSpaces.ts';
import { fitted, type Oklch } from './oklch.ts';

export type Part = 'l' | 'c' | 'h' | 'a';

/** The most chroma the slider goes to: past what any screen made yet shows. */
export const CHROMA_MAX = 0.4;

export const PART_MAX: Record<Part, number> = { l: 1, c: CHROMA_MAX, h: 360, a: 1 };

const STOPS = 12;

const css = ({ l, c, h, a }: Oklch): string =>
  `oklch(${round(l, 4)} ${round(c, 4)} ${round(h, 2)}${a < 1 ? ` / ${round(a, 3)}` : ''})`;

export function track(part: Part, color: Oklch): { background: string; srgbUntil?: number } {
  const count = part === 'a' ? 2 : STOPS;
  const stops = Array.from({ length: count }, (_, i) =>
    css({ ...color, a: 1, [part]: (PART_MAX[part] * i) / (count - 1) }),
  );
  const background = `linear-gradient(to right, ${stops.join(', ')})`;
  return part === 'c' ? { background, srgbUntil: fitted({ ...color, c: CHROMA_MAX }).c } : { background };
}
