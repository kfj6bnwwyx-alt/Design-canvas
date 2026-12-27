// `box-shadow` as layers. A browser reports each as `rgb(0, 0, 0) 0px 4px 6px -1px`, and Tailwind's ring utilities add
// layers that draw nothing, so what a shadow is compares and reads by the layers that show.

import { splitLayers, splitParts } from './valueParts.ts';

export interface ShadowLayer {
  inset: boolean;
  /** Lengths as written: `0px`, `0.5rem`, `0`. */
  x: string;
  y: string;
  blur: string;
  spread: string;
  /** `currentcolor` when the layer names none. */
  color: string;
}

const LENGTH = /^[+-]?(\d*\.)?\d+(px|rem|em)?$/;

/** A length in px (rem at 16px); NaN for one that depends on the element (`em`) or isn't a length. */
export function shadowPx(length: string): number {
  const m = /^([+-]?(?:\d*\.)?\d+)(px|rem)?$/.exec(length);
  if (!m) return Number.NaN;
  return Number(m[1]) * (m[2] === 'rem' ? 16 : 1);
}

function parseLayer(text: string): ShadowLayer | null {
  const parts = splitParts(text);
  const lengths = parts.filter((p) => LENGTH.test(p));
  const rest = parts.filter((p) => !LENGTH.test(p) && p !== 'inset');
  if (lengths.length < 2 || lengths.length > 4 || rest.length > 1 || rest.some((p) => p.startsWith('var(')))
    return null;
  const [x, y, blur = '0px', spread = '0px'] = lengths;
  return { inset: parts.includes('inset'), x, y, blur, spread, color: rest[0] ?? 'currentcolor' };
}

/** The layers of a `box-shadow` value: none for `none`, null for what can't be read (`var()` among them). */
export function parseShadow(value: string): ShadowLayer[] | null {
  const text = value.trim();
  if (!text || text === 'none') return [];
  const layers = splitLayers(text).map(parseLayer);
  return layers.every((l) => l !== null) ? (layers as ShadowLayer[]) : null;
}

const CLEAR = /^(transparent|#0000|#00000000|(rgba?|hsla?|oklab|oklch|lab|lch|color)\(.*(,|\/)\s*0(\.0+)?%?\s*\))$/i;
/** `rgb(0, 0, 0)` has three arguments, so its last 0 is a channel, not an alpha. */
const OPAQUE_FORM = /^(rgb|hsl)a?\(\s*[^,()/]+,[^,()/]+,[^,()/]+\)$/i;

const isClear = (color: string): boolean => CLEAR.test(color) && !OPAQUE_FORM.test(color);

/** A layer that draws something: it has a colour that shows, and isn't wholly behind the box (all four lengths zero). */
export const showsLayer = (l: ShadowLayer): boolean =>
  !isClear(l.color) && [l.x, l.y, l.blur, l.spread].some((n) => shadowPx(n) !== 0);

/** A layer as CSS, in the order it is written: `inset 0px 4px 8px 0px rgba(0, 0, 0, 0.2)`. */
export const formatLayer = ({ inset, x, y, blur, spread, color }: ShadowLayer): string =>
  `${inset ? 'inset ' : ''}${x} ${y} ${blur} ${spread} ${color}`;

export const formatShadow = (layers: readonly ShadowLayer[]): string =>
  layers.length ? layers.map(formatLayer).join(', ') : 'none';

/**
 * A computed `box-shadow` without the layers that draw nothing, `none` when none draws. As it is when every layer
 * shows, or when it can't be read.
 */
export function visibleShadow(value: string): string {
  const layers = parseShadow(value);
  if (!layers || layers.every(showsLayer)) return value;
  const kept = splitLayers(value.trim()).filter((_, i) => showsLayer(layers[i]));
  return kept.join(', ') || 'none';
}
