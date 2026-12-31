import type { Scope } from '../model/edits.ts';
import type { CssFramework } from '../shared/edit.ts';
import type { StyleProp } from '../shared/protocol.ts';
import type { NamedShadow } from './shadows.ts';
import { PROPS } from './styleProps.ts';

/** What a change starts from: the class that set the property (null when none did) and the value the page really has. */
export interface Was {
  cls: string | null;
  value: string;
}

/**
 * How a CSS framework expresses and steps a property (SPEC.md section 3):
 * raw CSS, Tailwind (theme scale, class swaps like `pt-3 → pt-4`) or
 * Bootstrap (`0–5` spacing, `fs-1…6`), picked by framework detection.
 */
export interface CssScale {
  css: CssFramework;
  /** The framework's named shadows, which the panel offers; absent where there's no such scale. */
  shadows?: readonly NamedShadow[];
  /**
   * The payload value for a CSS value: a class (`pt-4`, `md:max-xl:pt-4`) when
   * the framework can express it, an arbitrary-value class (`pt-[13px]`) or the
   * raw value when it can't. `was` is what the change starts from, which a framework may keep the name of (Tailwind's
   * `bg-brand/50` with only its alpha changed stays `bg-brand/30`).
   */
  describe(prop: StyleProp, value: string, scope: Scope | null, was?: Was): string;
  /** The class on the element that sets `prop` in this scope today, or null (then `from` is the CSS value). */
  current(prop: StyleProp, classes: string, scope: Scope | null): string | null;
  /**
   * The class under a width variant (`md:p-6`) that sets `prop` on an element with these `classes` at a screen `width` px
   * wide, when there is one: it, not the base class, is what the page shows there. Absent where a framework has no variants.
   */
  inForce?(prop: StyleProp, classes: string, width: number): string | null;
  /**
   * Whether a class is under a variant that depends on more than the screen's width (`dark:p-6`, `hover:p-6`): only
   * the page can say whether it's in force.
   */
  stateVariant?(cls: string): boolean;
  /**
   * The class that sets `prop` only while the element is pointed at, focused or pressed (`hover:p-6`), or null. It is
   * never what the page rests at, so it only adds words to a change (`variantOverride.ts`). Absent as `inForce` is.
   */
  passing?(prop: StyleProp, classes: string): string | null;
  /** Whether a class under a width variant (`md:p-6`) applies at a screen `width` px wide; false for any other class. */
  appliesAt?(cls: string, width: number): boolean;
  /** Whether `value` is on the framework's scale; false flags an edit for the guardrails. */
  onScale(prop: StyleProp, value: string): boolean;
  /**
   * The theme variable the class `describe` gives is, when the framework's own names are variables (Tailwind 4's
   * `text-xl` is `--text-xl`): a swap from one theme class to another is a token for a token, not a plain value.
   */
  themeToken?(prop: StyleProp, value: string): string | undefined;
  /** The next value when stepping `value` by `steps` (negative = down): px, or percent for opacity. */
  step(prop: StyleProp, value: number, steps: number): number;
}

/** A step with no scale to follow: the property's own increment, and only margins go below zero. */
export function stepRaw(prop: StyleProp, value: number, steps: number): number {
  const { kind, rawStep } = PROPS[prop];
  const next = value + steps * rawStep;
  return kind === 'margin' ? next : Math.max(0, next);
}

export const rawCss: CssScale = {
  css: 'none',
  describe: (_prop, value) => value,
  current: () => null,
  onScale: () => true,
  step: stepRaw,
};

/** `16px` → 16, `0` → 0; anything that isn't a plain px length (`normal`, `auto`, `1.5`) → null. */
export function px(value: string): number | null {
  const text = value.trim();
  if (text === '0') return 0;
  // Browsers write very large lengths in exponents: `rounded-full` is `3.35544e+07px`.
  const m = /^(-?\d*\.?\d+(?:e[+-]?\d+)?)px$/i.exec(text);
  return m ? Number(m[1]) : null;
}

export const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
export const near = (a: number, b: number) => Math.abs(a - b) < 0.01;

/**
 * Step along a sorted list of values: from a value on the list move `steps`
 * entries; from a value between entries the first step lands on the
 * neighbour in that direction. Clamped to the ends.
 */
export function stepOnScale(list: number[], value: number, steps: number): number {
  if (!list.length || steps === 0) return value + steps;
  const exact = list.findIndex((v) => near(v, value));
  let i: number;
  if (exact >= 0) i = exact + steps;
  else if (steps > 0) {
    const above = list.findIndex((v) => v > value);
    // Already past the top: stepping up must never make the value smaller.
    if (above < 0) return value;
    i = above + steps - 1;
  } else {
    const below = list.findLastIndex((v) => v < value);
    if (below < 0) return value;
    i = below + steps + 1;
  }
  return list[Math.max(0, Math.min(list.length - 1, i))];
}

/**
 * Past the end of a size ladder there's no scale left, but a box can still be
 * that big, so keep going by the ladder's last gap rather than getting stuck.
 */
export function stepOnLadder(ladder: number[], value: number, steps: number): number {
  const top = ladder[ladder.length - 1];
  if (value < top || (near(value, top) && steps < 0)) return stepOnScale(ladder, value, steps);
  return Math.max(top, value + steps * (top - ladder[ladder.length - 2]));
}

/** Ascending, each once. */
export const sortedScale = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** `from` up to `to` in increments of `by`, including `to`. */
export function ladderRun(from: number, to: number, by: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to; v += by) out.push(v);
  return out;
}
