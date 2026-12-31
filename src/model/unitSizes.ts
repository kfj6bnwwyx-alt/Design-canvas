// `rem` and `em` against the page's own sizes, for telling an edit that changes nothing from one that doesn't (SPEC.md,
// "Verification"). The shell can't see the root's font size or an element's, but the inspector's snapshot of the
// selection carries both, so a length in either unit is worked out to pixels when that is known, and left alone when not
// (a percentage is of a box the shell can't see). A plain module: `recordChange` in edits.ts asks.

import type { ElementSnapshot } from '../shared/protocol.ts';
import type { TrackedEdit } from './edits.ts';
import { sameCssValue } from './tokenValues.ts';

/** What one `rem` and one `em` come to in pixels here, where it is known. */
export interface Units {
  rem?: number;
  em?: number;
}

const LENGTH = /^(-?(?:\d+\.?\d*|\.\d+))(rem|em|px)$/i;
const SAME = 1e-6;

const positive = (n: number | undefined): number | undefined => (n !== undefined && n > 0 ? n : undefined);

const pixelsOf = (value: string | undefined): number | undefined => {
  const m = value ? /^(-?[\d.]+)px$/.exec(value) : null;
  return m ? Number(m[1]) : undefined;
};

/** Whether the edit moves the element's own font size, which an `em` of any other prop follows. */
const movesFontSize = (t: TrackedEdit | undefined): boolean =>
  !!t &&
  (t.edit.changes.some((c) => c.prop === 'font-size') || Object.keys(t.values).some((k) => k.startsWith('font-size|')));

/**
 * The sizes a length of `prop` on `el` is worked out against. `rem` is the root's; `em` is the element's own font size,
 * for every prop but its font size (that `em` is the parent's) and when the edit changes the font size (the snapshot
 * may show a preview, and the source's `em` is another size than the one on screen).
 */
export function unitsFor(el: ElementSnapshot, prop: string, edit: TrackedEdit | undefined): Units {
  const rem = positive(el.rootFontSize);
  const em = prop === 'font-size' || movesFontSize(edit) ? undefined : positive(pixelsOf(el.styles?.['font-size']));
  return { ...(rem && { rem }), ...(em && { em }) };
}

/** One space-separated part as pixels, or as it is when it can't be worked out. */
function resolve(part: string, units: Units): string {
  const m = LENGTH.exec(part);
  if (!m) return part;
  const unit = m[2].toLowerCase();
  const size = unit === 'px' ? 1 : units[unit as 'rem' | 'em'];
  return size === undefined ? part : `${Number(m[1]) * size}px`;
}

const resolved = (value: string, units: Units): string[] =>
  value
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((p) => resolve(p, units));

const samePart = (a: string, b: string): boolean => {
  const [x, y] = [pixelsOf(a), pixelsOf(b)];
  return x !== undefined && y !== undefined ? Math.abs(x - y) <= SAME : a === b;
};

/**
 * Whether two CSS values of an element are one value: as `sameCssValue` has it, or the same length once `rem` and `em`
 * are worked out (`1rem` and `16px` where the root is 16px). A part that can't be worked out is compared as written.
 */
export function sameCssValueIn(a: string, b: string, units: Units): boolean {
  if (sameCssValue(a, b)) return true;
  const [x, y] = [resolved(a, units), resolved(b, units)];
  return x.length === y.length && x.every((part, i) => samePart(part, y[i]));
}
