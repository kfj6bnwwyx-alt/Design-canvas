// Tailwind's classes for borders and shadows: `border`, `border-2`, `border-red-500`, `shadow-md`. A width or colour
// set on one side (`border-t-4`) is among the classes a change of all four replaces, so they're named together.

import { compactRgb } from '../model/colors.ts';
import { parseShadow, showsLayer } from '../shared/shadow.ts';
import { fmt, px } from './scaleCore.ts';
import { type NamedShadow, noShadow, shadowNamed } from './shadows.ts';

/** A value as a class, and whether that's on the scale rather than an arbitrary value. */
interface ClassFor {
  cls: string;
  on: boolean;
}

/** v3's `border-*` widths beside bare `border`, which is 1px; v4 takes any whole number. */
const V3_WIDTHS = [0, 2, 4, 8];
export const BORDER_STEPS = [0, 1, 2, 4, 8];

const underscored = (value: string) => value.trim().replace(/\s+/g, '_');

export function borderWidthClass(v4: boolean, value: string): ClassFor {
  const n = px(value);
  if (n === null) return { cls: `border-[${underscored(value)}]`, on: false };
  if (n === 1) return { cls: 'border', on: true };
  const named = v4 ? Number.isInteger(n) && n >= 0 : V3_WIDTHS.includes(n);
  return named ? { cls: `border-${fmt(n)}`, on: true } : { cls: `border-[${fmt(n)}px]`, on: false };
}

/** A shadow written inside brackets: layers apart at commas with no space, each layer's parts at underscores. */
function arbitraryShadow(value: string): string {
  const layers = parseShadow(value)?.filter(showsLayer);
  if (!layers?.length) return underscored(value);
  return layers
    .map((l) => {
      const color = compactRgb(l.color) ?? l.color;
      return underscored(`${l.inset ? 'inset ' : ''}${l.x} ${l.y} ${l.blur} ${l.spread} ${color}`);
    })
    .join(',');
}

export function shadowClass(shadows: readonly NamedShadow[], value: string): ClassFor {
  if (noShadow(value)) return { cls: 'shadow-none', on: true };
  const named = shadowNamed(value, shadows);
  if (named) return { cls: named.name ? `shadow-${named.name}` : 'shadow', on: true };
  return { cls: `shadow-[${arbitraryShadow(value)}]`, on: false };
}

/** `border`, `border-2`, `border-t`, `border-x-[3px]`: a width, on all sides or some. */
const WIDTH_CLASS =
  /^border(-[trblxyse])?(-(\d+|\[(length:)?[\d.]+[a-z%]*\]|\(length:--[\w-]+\)|\[length:var\(.+\)\]))?$/;

/** What follows `border-` that isn't a colour. */
export const BORDER_NOT_COLOR =
  /^(\d+|solid|dashed|dotted|double|hidden|none|collapse|separate|spacing(-.*)?|opacity(-.*)?|[trblxyse](-.*)?)$/;

interface ClassToken {
  variant: string;
  base: string;
}

const joined = (found: ClassToken[]): string | null =>
  found.length ? found.map((t) => t.variant + t.base).join(' ') : null;

export const borderWidthClasses = (here: ClassToken[]): string | null =>
  joined(here.filter((t) => WIDTH_CLASS.test(t.base)));

export const borderColorClasses = (here: ClassToken[], isColor: (rest: string) => boolean): string | null =>
  joined(
    here.filter((t) => {
      const rest = /^border(?:-[trblxyse])?-(.+)$/.exec(t.base)?.[1];
      return rest !== undefined && isColor(rest);
    }),
  );

/** Whether what follows `shadow-` sets the shadow itself: a named size, a written one or a variable, not its colour. */
function isShadowValue(shadows: readonly NamedShadow[], rest: string): boolean {
  if (rest === 'none' || shadows.some((s) => s.name === rest)) return true;
  if (rest.startsWith('(')) return rest.startsWith('(--');
  return rest.startsWith('[') && !/^\[(#|color:|(rgba?|hsla?|oklch|oklab)\()/.test(rest);
}

export const shadowClasses = (here: ClassToken[], shadows: readonly NamedShadow[]): string | null =>
  joined(
    here.filter((t) => {
      // v4 still takes bare `shadow`, which its theme doesn't list.
      if (t.base === 'shadow') return true;
      const rest = /^shadow-(.+)$/.exec(t.base)?.[1];
      return rest !== undefined && isShadowValue(shadows, rest);
    }),
  );
