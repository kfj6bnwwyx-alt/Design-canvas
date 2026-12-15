// A colour whose class names it (`bg-brand/50`) keeps the name when only the alpha changes: `bg-brand/30`, not `bg-[#1f6feb]/30`.

import { parseColor, sameColor, withAlpha } from './colors.ts';
import type { Was } from './scaleCore.ts';

/** What this needs of a project's Tailwind: whether a name is a palette colour, and how it writes an alpha. */
export interface NameKeeping {
  isColor: (name: string) => boolean;
  modifier: (alpha: number) => string;
}

/** Names that are colours but not a colour of the palette: they have no alpha to change. */
const NO_ALPHA = new Set(['transparent', 'current', 'inherit']);
/** Alpha so near 1 that the colour is opaque. */
const OPAQUE = 0.995;

/** The name in `prefix-name` or `prefix-name/50`, or v4's variable shorthand `prefix-(--name)`; null for an arbitrary value or another prefix. */
function nameIn(base: string, prefix: string): string | null {
  const m = new RegExp(`^${prefix}-(\\(--[\\w-]+\\)|[a-z][a-z0-9-]*)(?:/.+)?$`).exec(base);
  return m && !NO_ALPHA.has(m[1]) ? m[1] : null;
}

/** Whether two colours differ only in alpha (to the rounding the colour well does). */
function sameBesidesAlpha(a: string, b: string): boolean {
  const [x, y] = [withAlpha(a, 1), withAlpha(b, 1)];
  return x !== null && y !== null && sameColor(x, y) === true;
}

/**
 * The class for `value` that keeps the palette name `was.cls` has, with the new alpha: null when the class names no
 * palette colour, the value isn't the same colour at another alpha, or the colour can't be read.
 */
export function keptName(
  keeping: NameKeeping,
  prefix: string,
  variant: string,
  value: string,
  was: Was,
): string | null {
  if (was.cls === null || !was.cls.startsWith(variant)) return null;
  const name = nameIn(was.cls.slice(variant.length), prefix);
  const alpha = parseColor(value)?.a;
  if (name === null || alpha === undefined || !keeping.isColor(name) || !sameBesidesAlpha(was.value, value))
    return null;
  const plain = `${variant}${prefix}-${name}`;
  return alpha >= OPAQUE ? plain : `${plain}${keeping.modifier(alpha)}`;
}
