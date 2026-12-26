// What the Border and Shadow groups work out from an element's values: when its sides differ, when a width needs a
// style to show by, and what a shadow's menu says.

import { parseShadow, showsLayer } from '../shared/shadow.ts';
import { splitParts } from '../shared/valueParts.ts';
import { px } from './scaleCore.ts';
import { type NamedShadow, noShadow, shadowNamed } from './shadows.ts';

/** Whether the sides of a whole-border value differ: a browser then reports more than one value. */
export const sidesDiffer = (value: string): boolean => splitParts(value).length > 1;

const UNDRAWN = new Set(['none', 'hidden']);

/**
 * The `border-style` to change along with a width, or null: `solid` where a width over zero would otherwise show
 * nothing, and back to `none` when the width returns to zero and the style was the canvas's own change.
 */
export function styleForWidth(style: string, width: string, styleChanged: boolean): string | null {
  const n = px(width);
  const drawn = n === null || n > 0;
  if (drawn) return splitParts(style).some((s) => UNDRAWN.has(s)) ? 'solid' : null;
  return styleChanged ? 'none' : null;
}

export interface ShadowOption {
  /** The value the menu sets. */
  css: string;
  label: string;
}

export interface ShadowMenu {
  options: ShadowOption[];
  /** The option showing now. */
  value: string;
  /** The shadow is none of the named ones, so it's edited by its first layer's parts. */
  custom: boolean;
  /** Layers beyond the first that show, which the fields leave as they are. */
  more: number;
}

const label = ({ name }: NamedShadow) => name || 'shadow';

/** The menu of a value: None and the named shadows, or what it has when it's none of them. */
export function shadowMenu(value: string, shadows: readonly NamedShadow[] | undefined, token?: string): ShadowMenu {
  const layers = (parseShadow(value) ?? []).filter(showsLayer);
  const more = Math.max(0, layers.length - 1);
  const options = [{ css: 'none', label: 'None' }, ...(shadows ?? []).map((s) => ({ css: s.css, label: label(s) }))];
  if (noShadow(value)) return { options, value: 'none', custom: false, more };
  const named = !token && shadows ? shadowNamed(value, shadows) : undefined;
  if (named) return { options, value: named.css, custom: false, more };
  return { options: [...options, { css: value, label: token ?? 'Custom' }], value, custom: !token, more };
}
