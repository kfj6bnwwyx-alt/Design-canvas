import type { BootstrapRadii, BootstrapTheme, BootstrapUnread } from '../../src/shared/project.ts';
import { inPx, type Outcome } from './sassExpr.ts';
import type { SassMap } from './sassMap.ts';
import type { SassScope } from './sassScope.ts';

// The lengths of Bootstrap's utilities a project's Sass changes: spacing, `fs-*` sizes and `rounded-*` corners.

/** One part of the theme, with the variables it was read from and the ones it couldn't read. */
export interface Part {
  theme: BootstrapTheme;
  set: string[];
  unread: string[];
  /** What the live page can be asked: the part of `unread` that is a value the canvas names a class for. */
  ask?: BootstrapUnread;
}

export const NOTHING: Part = { theme: {}, set: [], unread: [] };

const dollar = (names: string[]) => names.map((n) => `$${n}`);
const setOf = (scope: SassScope, names: string[]) => dollar(names.filter((n) => scope.isSet(n)));

/** An entry's length in px, or the variable that couldn't be read. */
function pixels(result: Outcome<Parameters<typeof inPx>[0]>, owner: string): Outcome<number> {
  if (!result.ok) return result;
  const n = inPx(result.value);
  return n === null ? { ok: false, blame: owner } : { ok: true, value: n };
}

/** The entries of a map in px, by key; or the variable that couldn't be read. */
function entries(scope: SassScope, map: SassMap, owner: string): Outcome<Map<string, number>> {
  const values = new Map<string, number>();
  for (const [key, text] of map) {
    const px = pixels(scope.entry(text, owner), owner);
    if (!px.ok) return px;
    values.set(key, px.value);
  }
  return { ok: true, value: values };
}

/** Keys 0, 1, 2… with none missing, as a list; null for any other set of keys. */
function dense(values: Map<string, number>): number[] | null {
  const list: number[] = [];
  for (const [key, n] of values) {
    if (!/^\d+$/.test(key)) return null;
    list[Number(key)] = n;
  }
  return list.length === values.size && list.every((n) => n !== undefined) ? list : null;
}

/** `$spacer` and `$spacers`: the classes `p-0…`, `m-0…` and `gap-0…` are worked out from them. */
export function readSpacers(scope: SassScope): Part {
  const names = ['spacer', 'spacers'];
  if (!names.some((n) => scope.isSet(n))) return NOTHING;
  const set = setOf(scope, names);
  const map = scope.map('spacers');
  const values = map ? entries(scope, map, 'spacers') : null;
  const list = values?.ok ? dense(values.value) : null;
  if (list) return { theme: { spacers: list }, set, unread: [] };
  const blame = values && !values.ok && values.blame ? values.blame : 'spacers';
  return { theme: {}, set: [], unread: [`$${blame}`], ask: { spacers: true } };
}

const FONT_NAMES = [
  'font-size-base',
  'h1-font-size',
  'h2-font-size',
  'h3-font-size',
  'h4-font-size',
  'h5-font-size',
  'h6-font-size',
  'font-sizes',
];
/** `fs-1…6` at full size, in px: what stands in for an entry that can't be read. */
export const FS_DEFAULT = [40, 32, 28, 24, 20, 16];

/** `$font-size-base`, the heading sizes and `$font-sizes`: what `fs-1…6` are. */
export function readFontSizes(scope: SassScope): Part {
  if (!FONT_NAMES.some((n) => scope.isSet(n))) return NOTHING;
  const map = scope.map('font-sizes');
  if (!map) return { ...NOTHING, unread: ['$font-sizes'], ask: { fontSizes: [1, 2, 3, 4, 5, 6] } };
  const unread = new Set<string>();
  const asked: number[] = [];
  const sizes = FS_DEFAULT.map((fallback, i) => {
    const text = map.get(String(i + 1));
    if (text === undefined) return fallback;
    const px = pixels(scope.entry(text, 'font-sizes'), 'font-sizes');
    if (px.ok) return px.value;
    unread.add(`$${px.blame ?? 'font-sizes'}`);
    asked.push(i + 1);
    return fallback;
  });
  const differs = sizes.some((n, i) => n !== FS_DEFAULT[i]);
  const ask = asked.length ? { fontSizes: asked } : undefined;
  return differs
    ? { theme: { fontSizes: sizes }, set: setOf(scope, FONT_NAMES), unread: [...unread], ask }
    : { ...NOTHING, unread: [...unread], ask };
}

const RADIUS_VARIABLES: Record<keyof BootstrapRadii, string> = {
  sm: 'border-radius-sm',
  base: 'border-radius',
  lg: 'border-radius-lg',
  xl: 'border-radius-xl',
  xxl: 'border-radius-xxl',
  pill: 'border-radius-pill',
};

/** `$border-radius` and its sizes, for each the project sets. */
export function readRadii(scope: SassScope): Part {
  const radii: BootstrapRadii = {};
  const set: string[] = [];
  const unread: string[] = [];
  const asked: Array<keyof BootstrapRadii> = [];
  for (const [size, name] of Object.entries(RADIUS_VARIABLES) as [keyof BootstrapRadii, string][]) {
    if (!scope.isSet(name)) continue;
    const px = pixels(scope.length(name), name);
    if (px.ok) {
      radii[size] = px.value;
      set.push(`$${name}`);
    } else {
      unread.push(`$${px.blame ?? name}`);
      asked.push(size);
    }
  }
  const ask = asked.length ? { radii: asked } : undefined;
  return { theme: Object.keys(radii).length ? { radii } : {}, set, unread, ask };
}
