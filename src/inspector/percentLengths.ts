// A percent length under an `!important` rule, which beats the animation the probe tries a value with (probe.ts), is
// worked out here from the boxes it refers to. Only where it is certain: a percent of a width is the containing block's
// content width (its padding box for something placed absolutely or fixed), a percent of a height is the containing
// block's height only when that is definite, a flex item's size holds where flex leaves it alone or shrinks it by sizes
// that are all certain (flexShrink.ts), a grid item refers to its area (itemFacts.ts), and anything the arithmetic can't stand for (a size flex grows or shrinks by uncertain sizes, a clamp by min or max, a vertical writing mode, a margin the browser adjusts) is left to say it can't be worked out.
// What the page's boxes are is read in percentFacts.ts; this is the arithmetic and the rules.

export type Axis = 'width' | 'height';

/** The properties whose percent refers to a width, and those to a height. Not `min-*` and `max-*`, which a browser reports as written. */
const OF_WIDTH = /^(?:width|left|right|padding-(?:top|right|bottom|left)|margin-(?:top|right|bottom|left))$/;
const OF_HEIGHT = /^(?:height|top|bottom)$/;

export const axisOf = (prop: string): Axis | null =>
  OF_WIDTH.test(prop) ? 'width' : OF_HEIGHT.test(prop) ? 'height' : null;

/** A number of px as a computed length: no more digits than a browser gives. */
export const px = (n: number): string => `${Math.round(n * 1000) / 1000}px`;

const PERCENT = /^(-?(?:\d+\.?\d*|\.\d+))%$/;

/** The percent in a value that is only one, as a fraction; null for anything else (`calc()`, `50% 50%`). */
export function fractionOf(value: string): number | null {
  const m = PERCENT.exec(value.trim());
  return m ? Number(m[1]) / 100 : null;
}

/** The boxes a percent on one element refers to, and what could make its used value differ from the arithmetic. */
export interface PercentFacts {
  position: string;
  display: string;
  /** The containing block's parent display: what lays the element out. Empty when there is no parent to ask. */
  parentDisplay: string;
  /** Writing mode horizontal and direction left to right, for the element and what contains it. */
  horizontalLtr: boolean;
  /** Whether the element's own width is `auto`; null when the browser can't say. */
  widthAuto: boolean | null;
  /**
   * The containing block, or null when it can't be found. `contentHeight` is null when it isn't definite, and either
   * is when a grid item's area can't be told.
   */
  block: {
    contentWidth: number | null;
    contentHeight: number | null;
    paddingWidth: number;
    paddingHeight: number;
  } | null;
  /** Whether the element's own min and max along the axis leave its size alone. */
  clampFree: boolean;
  /** The most a flex item's size may be for flex to leave it alone; endless for anything else, null when flex decides it. */
  room: number | null;
  /** What a `width` or `height` of this size comes to when its flex line shrinks it; null when it doesn't, or can't be told. */
  shrunk?: (size: number) => number | null;
  /** What a border box can't be smaller than along the axis (padding and border), 0 for a content box. */
  floor: number;
}

const FLOW = new Set(['block', 'flow-root', 'list-item', 'inline-block']);
const ITEMS = new Set(['flex', 'inline-flex', 'grid', 'inline-grid']);
const PLACED = new Set(['absolute', 'fixed']);
/** Displays whose width and height are the box's own, so `width: 50%` is what comes out. */
const SIZED = new Set([...FLOW, ...ITEMS]);

/** A margin on the end side of a block in normal flow is made up by the browser when the width isn't auto. */
const adjusted = (prop: string, f: PercentFacts): boolean =>
  prop === 'margin-right' &&
  !ITEMS.has(f.parentDisplay) &&
  FLOW.has(f.display) &&
  f.display !== 'inline-block' &&
  f.widthAuto !== true;

function inFlowReference(prop: string, axis: Axis, f: PercentFacts): number | null {
  const block = f.block;
  if (!block || !(FLOW.has(f.parentDisplay) || ITEMS.has(f.parentDisplay))) return null;
  const sized = prop === 'width' || prop === 'height';
  if (sized && !SIZED.has(f.display)) return null;
  if (prop === 'left' || prop === 'right' || prop === 'top' || prop === 'bottom') {
    if (f.position !== 'relative') return null;
  }
  if (adjusted(prop, f)) return null;
  return axis === 'width' ? block.contentWidth : block.contentHeight;
}

/** What a percent for this property refers to, in px, or null when it can't be told for certain. */
export function referenceFor(prop: string, f: PercentFacts): number | null {
  const axis = axisOf(prop);
  if (!axis || !f.horizontalLtr || !f.block || f.display === 'none' || f.display === 'contents') return null;
  if (PLACED.has(f.position)) return axis === 'width' ? f.block.paddingWidth : f.block.paddingHeight;
  return inFlowReference(prop, axis, f);
}

/** Whether a flex container has the room to leave a size alone, to the hundredth of a px that layout rounds away. */
const fits = (used: number, room: number | null): boolean => room !== null && used <= room + 0.05;

/** What `value` for `prop` comes to by arithmetic against the boxes it refers to, or null when it isn't a plain percent or is uncertain. */
export function percentLength(prop: string, value: string, f: PercentFacts): string | null {
  const fraction = fractionOf(value);
  const reference = fraction === null ? null : referenceFor(prop, f);
  if (fraction === null || reference === null || !Number.isFinite(reference)) return null;
  const used = fraction * reference;
  const sized = prop === 'width' || prop === 'height';
  if (!sized) return px(used);
  if (!f.clampFree || used < f.floor) return null;
  const shrunk = f.shrunk?.(used) ?? null;
  if (shrunk !== null) return px(shrunk);
  return fits(used, f.room) ? px(used) : null;
}
