// Bootstrap's classes for a border's width and a shadow. `border-2` only sets the width's variable, so a width goes
// beside `border`, which draws the border (width, style and colour); `shadow-*` are its three default shadows.

import type { StyleProp } from '../shared/protocol.ts';
import { px } from './scaleCore.ts';
import { BOOTSTRAP_SHADOWS, noShadow, shadowNamed } from './shadows.ts';

export const BORDER_STEPS = [0, 1, 2, 3, 4, 5];

/** `border`, `border-0`, `border-2`, `border-top-0`: what sets a border's width or draws it. */
const WIDTH_CLASS = /^border(-(top|end|bottom|start))?(-0)?$|^border-[1-5]$/;
const SHADOW_CLASS = /^shadow(-(sm|lg|none))?$/;

function widthClass(value: string): string | null {
  const n = px(value);
  if (n === 0) return 'border-0';
  if (n === 1) return 'border';
  return n !== null && BORDER_STEPS.includes(n) ? `border border-${n}` : null;
}

function shadowClass(value: string): string | null {
  if (noShadow(value)) return 'shadow-none';
  const named = shadowNamed(value, BOOTSTRAP_SHADOWS);
  if (!named) return null;
  return named.name ? `shadow-${named.name}` : 'shadow';
}

/** The class for a border width or a shadow; undefined for any other property, null when no class says the value. */
export function borderShadowClass(prop: StyleProp, value: string): string | null | undefined {
  if (prop === 'border-width') return widthClass(value);
  if (prop === 'box-shadow') return shadowClass(value);
  return undefined;
}

/** The classes on an element that set a border width or a shadow; undefined for any other property. */
export function borderShadowCurrent(prop: StyleProp, classes: string[]): string | null | undefined {
  const pattern = prop === 'border-width' ? WIDTH_CLASS : prop === 'box-shadow' ? SHADOW_CLASS : null;
  if (!pattern) return undefined;
  return classes.filter((c) => pattern.test(c)).join(' ') || null;
}
