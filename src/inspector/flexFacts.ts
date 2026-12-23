// The flex line a size is in, read from the page: each item's basis, minimum, maximum and margins, so what a line that
// is too big comes to can be worked out (flexShrink.ts). Anything not certain gives no line.

import { contentBound } from './contentBound.ts';
import { type FlexItem, type FlexLine, shrunkSize } from './flexShrink.ts';
import { edgesOf, gapOf, hasUnseenItems, isFlex, mainAxis } from './itemFacts.ts';
import type { Axis } from './percentLengths.ts';

const get = (el: Element, prop: string): string => getComputedStyle(el).getPropertyValue(prop).trim();
const num = (el: Element, prop: string): number => Number.parseFloat(get(el, prop)) || 0;

const SIDES = { width: ['left', 'right'], height: ['top', 'bottom'] } as const;

type Typed = { value?: unknown; unit?: unknown };
const computed = (el: Element, prop: string): Typed | undefined =>
  (el as unknown as { computedStyleMap?: () => { get: (p: string) => Typed | undefined } })
    .computedStyleMap?.()
    .get(prop);

/** A length as written, a percent of the room resolved: a number, `auto` or `none`, or null for anything else. */
export function lengthIn(text: string, room: number): number | 'auto' | 'none' | null {
  if (text === 'auto' || text === 'none') return text;
  const m = /^(\d+(?:\.\d+)?|\.\d+)(px|%)$/.exec(text);
  if (!m) return null;
  return m[2] === 'px' ? Number(m[1]) : (Number(m[1]) / 100) * room;
}

/** The computed `width` or `height`, which `getComputedStyle` would give as used. */
function sizeAsWritten(el: Element, axis: Axis, room: number): number | 'auto' | 'none' | null {
  const value = computed(el, axis);
  if (!value) return null;
  if (typeof value.value === 'string') return lengthIn(value.value, room);
  const unit = value.unit === 'percent' ? '%' : value.unit;
  return lengthIn(`${value.value}${unit}`, room);
}

/** A border box for a length that is one of the content box, unless `box-sizing` says it already is. */
const borderBox = (el: Element, axis: Axis, size: number): number =>
  get(el, 'box-sizing') === 'border-box' ? Math.max(size, edgesOf(el, axis)) : size + edgesOf(el, axis);

const marginsOf = (el: Element, axis: Axis): number =>
  SIDES[axis].reduce(
    (sum, side) => sum + (computed(el, `margin-${side}`)?.value === 'auto' ? 0 : num(el, `margin-${side}`)),
    0,
  );

/** The minimum and, where it is `auto`, the size it is at most: the content's, and no more than a size that is set. */
function minimumOf(el: Element, axis: Axis, room: number, set: number | null) {
  const written = get(el, `min-${axis}`);
  const scrolls = ['hidden', 'scroll', 'auto'].includes(get(el, `overflow-${axis === 'width' ? 'x' : 'y'}`));
  if (written === 'auto' && !scrolls) {
    const content = contentBound(el, axis);
    const holds = content === null ? Number.POSITIVE_INFINITY : content + edgesOf(el, axis);
    return { min: 0, holds: set === null ? holds : Math.min(holds, set) };
  }
  const length = written === 'auto' ? 0 : lengthIn(written, room);
  return typeof length === 'number' ? { min: borderBox(el, axis, length), holds: 0 } : null;
}

function maximumOf(el: Element, axis: Axis, room: number): number | null {
  const length = lengthIn(get(el, `max-${axis}`), room);
  if (length === 'none') return Number.POSITIVE_INFINITY;
  return typeof length === 'number' ? borderBox(el, axis, length) : null;
}

/** An item whose size before flexing is `size` (of its `width` or `height`, a percent resolved), or null. */
function itemOf(el: Element, axis: Axis, room: number, size: number, set: number | null): FlexItem | null {
  const min = minimumOf(el, axis, room, set);
  const max = maximumOf(el, axis, room);
  if (!min || max === null || get(el, 'visibility') === 'collapse') return null;
  return {
    base: borderBox(el, axis, size),
    edges: edgesOf(el, axis),
    margin: marginsOf(el, axis),
    shrink: num(el, 'flex-shrink'),
    max,
    ...min,
  };
}

/** A sibling: its basis, or its `width` or `height` when the basis is `auto`. */
function sibling(el: Element, axis: Axis, room: number): FlexItem | null {
  const written = sizeAsWritten(el, axis, room);
  const set = typeof written === 'number' ? borderBox(el, axis, written) : null;
  const basis = lengthIn(get(el, 'flex-basis'), room);
  const size = basis === 'auto' ? written : basis;
  return typeof size === 'number' ? itemOf(el, axis, room, size, set) : null;
}

const inFlow = (el: Element): boolean =>
  get(el, 'display') !== 'none' && !['absolute', 'fixed'].includes(get(el, 'position'));

/** The other items on the target's line. One that wraps is alone on its own line when it is too big for one. */
function others(el: Element, parent: Element, axis: Axis, room: number): FlexItem[] | null {
  if (get(parent, 'flex-wrap') !== 'nowrap') return [];
  const found: FlexItem[] = [];
  for (const other of parent.children) {
    if (other === el || !inFlow(other)) continue;
    const item = get(other, 'display') === 'contents' ? null : sibling(other, axis, room);
    if (!item) return null;
    found.push(item);
  }
  return found;
}

/**
 * The line of a flex item whose size along the main axis is to be `size`, the item first; null where it can't be told,
 * or the item isn't sized by its `width` or `height` there.
 */
export function flexLine(el: Element, axis: Axis, room: number, size: number): FlexLine | null {
  const parent = el.parentElement;
  if (!parent || !isFlex(get(parent, 'display')) || axis !== mainAxis(parent) || !inFlow(el)) return null;
  const gap = gapOf(parent, axis === 'width' ? 'column-gap' : 'row-gap');
  if (gap === null || hasUnseenItems(parent) || get(el, 'flex-basis') !== 'auto') return null;
  const rest = others(el, parent, axis, room);
  const own = itemOf(el, axis, room, size, borderBox(el, axis, size));
  if (!rest || !own) return null;
  return { room, gaps: gap * rest.length, items: [own, ...rest] };
}

/** What an item's `width` or `height` of `size` comes to when its line shrinks it; null when it doesn't, or can't be told. */
export function shrunkTo(el: Element, axis: Axis, room: number | null, size: number): number | null {
  const line = room === null ? null : flexLine(el, axis, room, size);
  const used = line ? shrunkSize(line, 0) : null;
  if (used === null) return null;
  return get(el, 'box-sizing') === 'border-box' ? used : used - edgesOf(el, axis);
}
