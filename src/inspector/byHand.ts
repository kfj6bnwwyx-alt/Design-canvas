// What a value comes to when the page won't say. An `!important` rule on a
// property beats the animation the probe tries a value with (probe.ts), and
// a number or a percent has no property to stand in for it, so the few that are
// plain arithmetic are worked out here from the sizes the page does report. A percent length goes to
// percentLengths.ts, which says no where it isn't certain.

import { percentFactsOf } from './percentFacts.ts';
import { px as length, percentLength } from './percentLengths.ts';

const NUMBER = /^(\d*\.?\d+)(%|em)?$/;

/** `line-height: 1.5` and `150%` are both a multiple of the element's own font size. */
export function lineHeightByHand(value: string, fontSize: number): string | null {
  const m = NUMBER.exec(value.trim());
  if (!m || !Number.isFinite(fontSize) || m[2] === 'em') return null;
  return length(m[2] === '%' ? (Number(m[1]) / 100) * fontSize : Number(m[1]) * fontSize);
}

/** `font-size: 120%` and `1.2em` are a multiple of the parent's font size. */
export function fontSizeByHand(value: string, parentFontSize: number): string | null {
  const m = NUMBER.exec(value.trim());
  if (!m?.[2] || !Number.isFinite(parentFontSize)) return null;
  return length((m[2] === '%' ? Number(m[1]) / 100 : Number(m[1])) * parentFontSize);
}

/** The computed font size of an element in px, NaN when it can't be read. */
const fontSizeOf = (el: Element | null): number =>
  el ? Number.parseFloat(getComputedStyle(el).getPropertyValue('font-size')) : Number.NaN;

/** What `value` for `prop` comes to by arithmetic, or null when it isn't one of the few worked out here. */
export function resolveByHand(el: Element, prop: string, value: string): string | null {
  if (prop === 'line-height') return lineHeightByHand(value, fontSizeOf(el));
  if (prop === 'font-size') return fontSizeByHand(value, fontSizeOf(el.parentElement));
  return percentLength(prop, value, percentFactsOf(el, prop));
}
