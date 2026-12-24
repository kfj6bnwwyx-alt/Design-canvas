import type { NameProp, ResolvedValue, StyleProp } from '../shared/protocol.ts';
import { resolveByHand } from './byHand.ts';
import { gapOf } from './snapshot.ts';

// What a value comes to on an element depends on where it is: `1rem` on the root's
// font size, `50%` on the parent, `1.5` line height on its own font size. So it's
// tried on the element itself, with a Web Animation: unlike a style change that
// writes no attribute, so MutationObservers stay quiet, and it fires no transitions
// or events. It's cancelled in the same task, so nothing paints or sees a resize.

/** Long enough to never end while it's being read. */
const HOLD_MS = 1_000_000;

/** The same reading as a snapshot, so values compare like for like. */
export function readStyle(el: Element, prop: NameProp): string {
  const cs = getComputedStyle(el);
  return prop === 'gap' ? gapOf(cs) : cs.getPropertyValue(prop);
}

const camelCase = (prop: string) => prop.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

/** `read()` with the property at `value`, for just as long as it takes to read. */
export function readUnder<T>(el: Element, prop: string, value: string, read: () => T): T {
  const animation = el.animate({ [camelCase(prop)]: [value, value] }, { duration: HOLD_MS, fill: 'both' });
  try {
    return read();
  } finally {
    animation.cancel();
  }
}

/** Values to test a property with, whatever its type; each is only used where it's valid. */
const TEST_VALUES = [
  '1234.5px',
  'rgb(1, 2, 3)',
  '0.123',
  '123',
  'hidden',
  'clip',
  'none',
  'flex',
  'center',
  'end',
  'column',
  'row',
];

/**
 * Whether an animation can move this property at all. An `!important` rule beats
 * animations, and every Bootstrap utility is one. Then the value read back
 * is the rule's, whatever was tried, and mustn't be taken for an answer.
 */
function canMove(el: Element, prop: NameProp, base: string): boolean {
  return TEST_VALUES.some((v) => CSS.supports(prop, v) && readUnder(el, prop, v, () => readStyle(el, prop)) !== base);
}

/**
 * When the property itself is held by an `!important` rule, try a length or colour on
 * one nothing sets that takes the same units. Not `font-size`'s `em` or a percent,
 * whose meaning depends on the property.
 */
function viaStandIn(el: Element, prop: StyleProp, value: string): string | null {
  if (/%/.test(value) || (prop === 'font-size' && /\dem/.test(value))) return null;
  const standIn = ['outline-offset', 'outline-color'].find((p) => CSS.supports(p, value));
  return standIn ? readUnder(el, standIn, value, () => getComputedStyle(el).getPropertyValue(standIn)) : null;
}

/** What `value` for `prop` comes to on this element, without changing anything that stays changed. */
export function resolveValue(el: Element, prop: StyleProp, value: string): ResolvedValue {
  if (!CSS.supports(prop, value)) return { unresolved: `the browser doesn't read it as a ${prop}` };
  const base = readStyle(el, prop);
  const computed = readUnder(el, prop, value, () => readStyle(el, prop));
  if (computed !== base || canMove(el, prop, base)) return { computed };
  const held = viaStandIn(el, prop, value) ?? resolveByHand(el, prop, value);
  return held !== null ? { computed: held } : { unresolved: 'an !important rule holds this property' };
}

/**
 * Whether `value` tried on `prop` of this element computes to what the property computes to now, and an animation can
 * move the property at all (an `!important` rule holding it would make anything seem to hold). How a `var(--x)` is
 * confirmed as where a value comes from (usedTokens.ts).
 */
export function valueHolds(el: Element, prop: NameProp, value: string): boolean {
  if (!CSS.supports(prop, value)) return false;
  const base = readStyle(el, prop);
  return readUnder(el, prop, value, () => readStyle(el, prop)) === base && canMove(el, prop, base);
}
