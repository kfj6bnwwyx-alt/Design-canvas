import { type Corner, cornersOf, type Four, joinCorners } from '../shared/corners.ts';
import type { NameProp, ResolvedValue, StyleProp } from '../shared/protocol.ts';
import { resolveByHand } from './byHand.ts';
import { styleValue } from './snapshot.ts';

// What a value comes to on an element depends on where it is: `1rem` on the root's
// font size, `50%` on the parent, `1.5` line height on its own font size. So it's
// tried on the element itself, with a Web Animation: unlike a style change that
// writes no attribute, so MutationObservers stay quiet, and it fires no transitions
// or events. It's cancelled in the same task, so nothing paints or sees a resize.

/** Long enough to never end while it's being read. */
const HOLD_MS = 1_000_000;

/** The same reading as a snapshot, so values compare like for like. */
export function readStyle(el: Element, prop: NameProp | Corner): string {
  const cs = getComputedStyle(el);
  return styleValue(cs, prop);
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
  '1px 2px rgb(1, 2, 3)',
];

/**
 * Whether an animation can move this property at all. An `!important` rule beats
 * animations, and every Bootstrap utility is one. Then the value read back
 * is the rule's, whatever was tried, and mustn't be taken for an answer.
 */
function canMove(el: Element, prop: NameProp | Corner, base: string): boolean {
  return TEST_VALUES.some((v) => CSS.supports(prop, v) && readUnder(el, prop, v, () => readStyle(el, prop)) !== base);
}

/**
 * When the property itself is held by an `!important` rule, try a length or colour on
 * one nothing sets that takes the same units. Not `font-size`'s `em` or a percent,
 * whose meaning depends on the property.
 */
function viaStandIn(el: Element, prop: StyleProp, value: string): string | null {
  if (/%/.test(value) || (prop === 'font-size' && /\dem/.test(value))) return null;
  if (prop === 'border-radius') return cornersViaStandIn(el, value);
  return standInValue(el, value);
}

/** A radius's corners one at a time: the stand-in takes one length. */
function cornersViaStandIn(el: Element, value: string): string | null {
  const corners = cornersOf(value);
  const held = corners?.map((corner) => standInValue(el, corner));
  return held?.every((part): part is string => part !== null) ? joinCorners(held as Four) : null;
}

function standInValue(el: Element, value: string): string | null {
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
export function valueHolds(el: Element, prop: NameProp | Corner, value: string): boolean {
  if (!CSS.supports(prop, value)) return false;
  const base = readStyle(el, prop);
  return readsAs(el, prop, value, base) && canMove(el, prop, base);
}

/**
 * Whether the property reads under `value` as it would under `base`. An animation can read a value back in another
 * notation than the rule's (Chrome holds `oklch()`, `lab()` and `display-p3` colours as `oklab()`), so where the
 * two texts differ, what the property holds now is tried the same way and those two readings are compared.
 */
function readsAs(el: Element, prop: NameProp | Corner, value: string, base: string): boolean {
  const under = (v: string) => readUnder(el, prop, v, () => readStyle(el, prop));
  const held = under(value);
  return held === base || held === heldAs(el, prop, base, under);
}

/** How `base` reads back under an animation: the same however many names are tried against it, so worked out once. */
const asHeld = new WeakMap<Element, Map<string, string>>();

function heldAs(el: Element, prop: string, base: string, under: (value: string) => string): string {
  const known = asHeld.get(el) ?? new Map<string, string>();
  asHeld.set(el, known);
  const key = `${prop}\n${base}`;
  const found = known.get(key) ?? under(base);
  known.set(key, found);
  return found;
}
