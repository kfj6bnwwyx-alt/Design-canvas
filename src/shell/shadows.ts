// The shadows a framework names, and telling which of them a value is. Tailwind's are its default theme's (v3's and
// v4's differ), with a project's own `boxShadow` or `--shadow-*` over them; Bootstrap's are its default variables.

import { sameColor } from '../model/colors.ts';
import { formatShadow, parseShadow, type ShadowLayer, shadowPx, showsLayer } from '../shared/shadow.ts';

/** A shadow with a name: what the panel offers it as, and the CSS it is. */
export interface NamedShadow {
  /** The part after `shadow-` in a class: '' for bare `shadow`. */
  name: string;
  css: string;
}

const black = (alpha: number) => `rgba(0, 0, 0, ${alpha})`;
const two = (a: string, b: string, alpha = 0.1) => `${a} ${black(alpha)}, ${b} ${black(alpha)}`;

const SM = `0px 1px 2px 0px ${black(0.05)}`;
const BASE = two('0px 1px 3px 0px', '0px 1px 2px -1px');
const LARGER: Record<string, string> = {
  md: two('0px 4px 6px -1px', '0px 2px 4px -2px'),
  lg: two('0px 10px 15px -3px', '0px 4px 6px -4px'),
  xl: two('0px 20px 25px -5px', '0px 8px 10px -6px'),
  '2xl': `0px 25px 50px -12px ${black(0.25)}`,
};

export const TAILWIND_3_SHADOWS: Record<string, string> = {
  sm: SM,
  '': BASE,
  ...LARGER,
  inner: `inset 0px 2px 4px 0px ${black(0.05)}`,
};
/** v4 has `shadow-2xs` and `-xs`, moved the old `shadow` to `shadow-sm`, and makes inner shadows with `inset-shadow-*`. */
export const TAILWIND_4_SHADOWS: Record<string, string> = {
  '2xs': `0px 1px 0px 0px ${black(0.05)}`,
  xs: SM,
  sm: BASE,
  ...LARGER,
};

export const BOOTSTRAP_SHADOWS: NamedShadow[] = [
  { name: 'sm', css: `0px 2px 4px 0px ${black(0.075)}` },
  { name: '', css: `0px 8px 16px 0px ${black(0.15)}` },
  { name: 'lg', css: `0px 16px 48px 0px ${black(0.175)}` },
];

/** Half a pixel either way, as lengths compare elsewhere. */
const nearPx = (a: string, b: string) => Math.abs(shadowPx(a) - shadowPx(b)) <= 0.5;

const sameShade = (a: string, b: string) => a === b || (sameColor(a, b) ?? false);

const sameLayer = (a: ShadowLayer, b: ShadowLayer) =>
  a.inset === b.inset &&
  nearPx(a.x, b.x) &&
  nearPx(a.y, b.y) &&
  nearPx(a.blur, b.blur) &&
  nearPx(a.spread, b.spread) &&
  sameShade(a.color, b.color);

/** Whether two `box-shadow` values draw the same: their visible layers agree, however each is written. */
export function sameShadow(a: string, b: string): boolean {
  const [x, y] = [parseShadow(a), parseShadow(b)];
  if (!x || !y) return a.trim() === b.trim();
  const [seen, wanted] = [x.filter(showsLayer), y.filter(showsLayer)];
  return seen.length === wanted.length && seen.every((l, i) => sameLayer(l, wanted[i]));
}

/** Whether a value draws nothing. */
export const noShadow = (value: string): boolean => sameShadow(value, 'none');

/** The named shadow a value is, if any. */
export const shadowNamed = (value: string, shadows: readonly NamedShadow[]): NamedShadow | undefined =>
  shadows.find((s) => sameShadow(value, s.css));

/** The four lengths and colour of a shadow's first layer, which the panel's fields edit. */
export type LayerField = 'x' | 'y' | 'blur' | 'spread' | 'color';

/** What a first layer starts as where there's none to change: nothing offset, in a soft black. */
const NEW_LAYER: ShadowLayer = { inset: false, x: '0px', y: '0px', blur: '0px', spread: '0px', color: black(0.25) };

export const firstLayer = (value: string): ShadowLayer => (parseShadow(value) ?? []).find(showsLayer) ?? NEW_LAYER;

/**
 * The value with one field of its first visible layer changed, the other layers as they are. Layers that draw nothing
 * are left out.
 */
export function withLayerField(value: string, field: LayerField, to: string): string {
  const layers = (parseShadow(value) ?? []).filter(showsLayer);
  const [first = NEW_LAYER, ...rest] = layers;
  return formatShadow([{ ...first, [field]: to }, ...rest]);
}

/** Shadows of a theme over the framework's own, which a config that replaced them leaves out. */
export function shadowList(
  own: Record<string, string> | undefined,
  defaults: Record<string, string>,
  replaced: boolean,
): NamedShadow[] {
  const all = replaced ? { ...own } : { ...defaults, ...own };
  return Object.entries(all).map(([name, css]) => ({ name, css }));
}
