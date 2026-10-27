import type { CssFramework } from '../shared/edit.ts';
import type { StyleProp } from '../shared/protocol.ts';

/**
 * How a CSS framework expresses and steps a property. Phase 1 has only raw
 * CSS. Phase 2 adds Tailwind (theme scale, class swaps like `p-3 → p-4`) and
 * Bootstrap (`0–5` spacing, `fs-1…6`), picked by framework detection.
 */
export interface CssScale {
  css: CssFramework;
  /** The value to put in the payload for a computed CSS value (a class name, later). */
  describe(prop: StyleProp, value: string): string;
  /** The next numeric value when stepping `value` by `steps` (negative = down). */
  step(prop: StyleProp, value: number, steps: number): number;
}

export const rawCss: CssScale = {
  css: 'none',
  describe: (_prop, value) => value,
  step: (prop, value, steps) => {
    const next = value + steps;
    return prop.startsWith('margin') ? next : Math.max(0, next);
  },
};
