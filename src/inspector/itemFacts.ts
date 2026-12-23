// What a percent on a flex or grid item depends on, read from the layout as it stands. When the rule being looked for
// is in force, the boxes on the page are the ones it was laid out in: a flex item that would fit beside its siblings as
// they are wasn't shrunk, and a grid item's area is the track its margin edge starts at. Where that can't be read for
// certain the answer is null, and the value is left unresolved.

import type { Axis } from './percentLengths.ts';

const get = (el: Element, prop: string): string => getComputedStyle(el).getPropertyValue(prop).trim();
const num = (el: Element, prop: string): number => Number.parseFloat(get(el, prop)) || 0;

export const isFlex = (display: string) => display === 'flex' || display === 'inline-flex';
export const isGrid = (display: string) => display === 'grid' || display === 'inline-grid';

const SIDES = { width: ['left', 'right'], height: ['top', 'bottom'] } as const;
const sum = (el: Element, props: string[]) => props.reduce((total, prop) => total + num(el, prop), 0);

/** Padding and border along an axis. */
export const edgesOf = (el: Element, axis: Axis): number =>
  sum(
    el,
    SIDES[axis].flatMap((side) => [`padding-${side}`, `border-${side}-width`]),
  );

/** What a box takes along an axis beyond the size its `width` or `height` says. */
const aroundSize = (el: Element, axis: Axis): number =>
  sum(
    el,
    SIDES[axis].map((side) => `margin-${side}`),
  ) + (get(el, 'box-sizing') === 'border-box' ? 0 : edgesOf(el, axis));

/** A gap in px, or null for a percent. */
export function gapOf(parent: Element, prop: 'column-gap' | 'row-gap'): number | null {
  const value = get(parent, prop);
  if (value === 'normal') return 0;
  return value.endsWith('px') ? Number.parseFloat(value) : null;
}

/** Whether a container lays out something that is no child element: loose text, a pseudo-element or a slot's content. */
export function hasUnseenItems(parent: Element): boolean {
  const text = [...parent.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && !!n.nodeValue?.trim());
  const pseudo = ['::before', '::after'].some(
    (p) => !['none', 'normal', ''].includes(getComputedStyle(parent, p).getPropertyValue('content')),
  );
  return text || pseudo || !!parent.shadowRoot;
}

/** What the other items of a flex container take of its main axis, gaps included; null when it can't be told. */
function takenByOthers(el: Element, parent: Element, axis: Axis): number | null {
  const gap = gapOf(parent, axis === 'width' ? 'column-gap' : 'row-gap');
  if (gap === null || hasUnseenItems(parent)) return null;
  let taken = 0;
  for (const other of parent.children) {
    const display = get(other, 'display');
    if (other === el || display === 'none' || ['absolute', 'fixed'].includes(get(other, 'position'))) continue;
    const size = Number.parseFloat(get(other, axis));
    if (display === 'contents' || !Number.isFinite(size)) return null;
    taken += size + aroundSize(other, axis) + gap;
  }
  return taken;
}

export const mainAxis = (parent: Element): Axis =>
  get(parent, 'flex-direction').startsWith('column') ? 'height' : 'width';

/**
 * The most a flex item's `width` or `height` may be for the flex container to leave it as it is: endless across the
 * main axis or for an item that never shrinks, else the room its siblings leave. Null when flex decides the size.
 */
export function flexRoom(el: Element, parent: Element, axis: Axis, containerSize: number | null): number | null {
  if (axis !== mainAxis(parent)) return Number.POSITIVE_INFINITY;
  if (get(el, 'flex-basis') !== 'auto' || num(el, 'flex-grow') !== 0) return null;
  if (get(el, 'flex-shrink') === '0') return Number.POSITIVE_INFINITY;
  if (containerSize === null) return null;
  // A line that wraps holds only what fits it, so an item shrinks only when it is too big for a line of its own.
  const taken = get(parent, 'flex-wrap') === 'nowrap' ? takenByOthers(el, parent, axis) : 0;
  return taken === null ? null : containerSize - aroundSize(el, axis) - taken;
}

const STARTS = new Set(['normal', 'stretch', 'start', 'flex-start', 'self-start', 'left']);
const TRANSFORMS = ['transform', 'translate', 'rotate', 'scale'];

/** How an item is aligned: its own word, else what its container says for every item. */
const alignOf = (el: Element, parent: Element, own: string, all: string): string => {
  const value = get(el, own);
  return value === 'auto' ? get(parent, all) : value;
};

/** How many tracks an item covers, from its two lines; null for a named line or one counted from the end. */
export function spanOf(start: string, end: string): number | null {
  const span = /^span (\d+)$/.exec(start) ?? /^span (\d+)$/.exec(end);
  const line = (text: string) => (/^\d+$/.test(text) ? Number(text) : null);
  const [a, b] = [line(start), line(end)];
  const known = (text: string) => text === 'auto' || line(text) !== null || /^span \d+$/.test(text);
  if (!known(start) || !known(end)) return null;
  if (span) return Number(span[1]);
  return a !== null && b !== null ? Math.abs(a - b) || 1 : 1;
}

/**
 * How many tracks a grid's template declares, `repeat(3, 1fr)` three; null where it can't be counted from the text
 * (`auto-fill`, `subgrid`, none declared).
 */
export function explicitTracks(template: string): number | null {
  let count = 0;
  for (const token of topLevel(template.replace(/\[[^\]]*\]/g, ' '))) {
    const repeated = /^repeat\(\s*([^,]+),(.*)\)$/s.exec(token);
    if (!repeated) {
      if (['none', 'subgrid', 'masonry'].includes(token)) return null;
      count++;
      continue;
    }
    const inner = explicitTracks(repeated[2]);
    if (!/^\d+$/.test(repeated[1].trim()) || inner === null) return null;
    count += Number(repeated[1]) * inner;
  }
  return count || null;
}

/** The words of a value, a function's arguments kept with it. */
function topLevel(text: string): string[] {
  const words: string[] = [];
  let [word, depth] = ['', 0];
  for (const char of text) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    if (depth === 0 && /\s/.test(char)) {
      words.push(word);
      word = '';
    } else word += char;
  }
  return [...words, word].filter(Boolean);
}

/** A line counted from the end as the line it is in a grid of `tracks` explicit tracks; anything else as it is. */
export function fromStart(line: string, tracks: number | null): string {
  const back = /^-(\d+)$/.exec(line);
  return back && tracks !== null && Number(back[1]) <= tracks + 1 ? String(tracks + 2 - Number(back[1])) : line;
}

/** The sizes of a grid's tracks as laid out, those it made for its items included; null when they aren't all lengths. */
export function trackSizes(text: string): number[] | null {
  const parts = text
    .replace(/\[[^\]]*\]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return parts.length && parts.every((p) => /^[\d.]+px$/.test(p)) ? parts.map(Number.parseFloat) : null;
}

/** The size of the area that starts at `offset` in a grid; null when no one track starts there. */
export function areaAt(tracks: number[], gap: number, span: number, offset: number): number | null {
  const found: number[] = [];
  let start = 0;
  tracks.forEach((size, i) => {
    if (Math.abs(start - offset) < 0.1) found.push(i);
    start += size + gap;
  });
  if (found.length !== 1 || found[0] + span > tracks.length) return null;
  return tracks.slice(found[0], found[0] + span).reduce((a, b) => a + b, 0) + gap * (span - 1);
}

/** Whether an item is drawn where the grid put it, unmoved and at its own scale. */
function isInPlace(el: Element, parent: Element): boolean {
  const offset = (side: string) => ['auto', '0px'].includes(get(el, side));
  const position = get(el, 'position');
  if (position !== 'static' && !(position === 'relative' && offset('left') && offset('top'))) return false;
  if (TRANSFORMS.some((prop) => !['none', ''].includes(get(el, prop)))) return false;
  return Math.abs(parent.getBoundingClientRect().width - (parent as HTMLElement).offsetWidth) < 1;
}

/** Where an item's margin edge is from the start of its container's content box. */
function offsetIn(el: Element, parent: Element, axis: Axis): number {
  const [box, outer] = [el.getBoundingClientRect(), parent.getBoundingClientRect()];
  return axis === 'width'
    ? box.left -
        num(el, 'margin-left') -
        outer.left -
        parent.clientLeft -
        num(parent, 'padding-left') +
        parent.scrollLeft
    : box.top - num(el, 'margin-top') - outer.top - parent.clientTop - num(parent, 'padding-top') + parent.scrollTop;
}

/** The explicit tracks of a grid's columns or rows as declared; null beside named areas, which declare tracks too. */
function explicitCount(parent: Element, line: 'column' | 'row'): number | null {
  if (get(parent, 'grid-template-areas') !== 'none') return null;
  const map = (parent as Element & { computedStyleMap?: () => { get: (p: string) => unknown } }).computedStyleMap?.();
  const declared = map?.get(`grid-template-${line}s`);
  return declared ? explicitTracks(String(declared)) : null;
}

/** One side of the grid area an item is in, which its percents refer to; null when it can't be told. */
export function gridArea(el: Element, parent: Element, axis: Axis): number | null {
  const [line, self, items, content] =
    axis === 'width'
      ? (['column', 'justify-self', 'justify-items', 'justify-content'] as const)
      : (['row', 'align-self', 'align-items', 'align-content'] as const);
  if (!STARTS.has(alignOf(el, parent, self, items)) || !STARTS.has(get(parent, content))) return null;
  const tracks = trackSizes(get(parent, `grid-template-${line}s`));
  const gap = gapOf(parent, `${line}-gap`);
  const explicit = explicitCount(parent, line);
  const [start, end] = [get(el, `grid-${line}-start`), get(el, `grid-${line}-end`)];
  const span = spanOf(fromStart(start, explicit), fromStart(end, explicit));
  if (!tracks || gap === null || span === null || !isInPlace(el, parent)) return null;
  return areaAt(tracks, gap, span, offsetIn(el, parent, axis));
}

/**
 * Whether an item of `auto` height has a height all the same, which a percent in it may refer to: stretched across its
 * row, or laid out along a column whose own height is known.
 */
export function heightFromContainer(
  parent: Element,
  align: { self: string; autoMargin: boolean },
  parentIsDefinite: () => boolean,
): boolean {
  const display = get(parent, 'display');
  if (isFlex(display) && mainAxis(parent) === 'height') return parentIsDefinite();
  if (!isFlex(display) && !isGrid(display)) return false;
  const how = align.self === 'auto' ? get(parent, 'align-items') : align.self;
  return !align.autoMargin && (how === 'normal' || how === 'stretch');
}
