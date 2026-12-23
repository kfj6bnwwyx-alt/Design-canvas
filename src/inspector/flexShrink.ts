// How a single flex line shares out what it lacks: the CSS flexbox rule for resolving flexible lengths when the items
// are bigger than the container, with their minimums and maximums. Sizes are border boxes, in px.

/** One item of a line, as flex layout sees it. */
export interface FlexItem {
  base: number;
  /** Padding and border along the main axis, which a size can't go under and `flex-shrink` doesn't weigh. */
  edges: number;
  margin: number;
  shrink: number;
  min: number;
  max: number;
  /**
   * For a minimum of `auto`, which is the content's smallest size: a size it is at most, so an item that ends no smaller
   * than this is not held by it. Endless where no such size is known.
   */
  holds: number;
}

export interface FlexLine {
  /** The container's content size along the main axis. */
  room: number;
  gaps: number;
  items: FlexItem[];
}

const clamp = (item: FlexItem, size: number): number => Math.max(item.edges, item.min, Math.min(item.max, size));

const outer = (items: FlexItem[], sizes: number[]): number =>
  items.reduce((total, item, i) => total + sizes[i] + item.margin, 0);

interface State {
  sizes: number[];
  frozen: boolean[];
}

/** What is left for the unfrozen items to give up (negative), less where their `flex-shrink`s add to under 1. */
function lacking(line: FlexLine, state: State, initial: number): number {
  const at = line.items.map((item, i) => (state.frozen[i] ? state.sizes[i] : item.base));
  const left = line.room - line.gaps - outer(line.items, at);
  const sum = line.items.reduce((total, item, i) => total + (state.frozen[i] ? 0 : item.shrink), 0);
  return sum < 1 && Math.abs(initial * sum) < Math.abs(left) ? initial * sum : left;
}

/** One pass: share it out by scaled shrink factor, then freeze what a minimum or maximum stopped. */
function share(line: FlexLine, state: State, initial: number): void {
  const left = lacking(line, state, initial);
  const weight = (i: number) =>
    state.frozen[i] ? 0 : line.items[i].shrink * (line.items[i].base - line.items[i].edges);
  const total = line.items.reduce((sum, _, i) => sum + weight(i), 0);
  const wanted = line.items.map((item, i) => item.base + (total > 0 ? (Math.min(left, 0) * weight(i)) / total : 0));
  const off = line.items.map((item, i) => (state.frozen[i] ? 0 : clamp(item, wanted[i]) - wanted[i]));
  const violation = off.reduce((a, b) => a + b, 0);
  line.items.forEach((item, i) => {
    if (state.frozen[i]) return;
    state.sizes[i] = clamp(item, wanted[i]);
    state.frozen[i] = Math.abs(violation) < 1e-6 || (violation > 0 ? off[i] > 0 : off[i] < 0);
  });
}

/**
 * The size of the item at `index` once the line has shrunk to fit; null when the line isn't too big (flex doesn't shrink
 * it) or an `auto` minimum may hold an item above what the arithmetic gives.
 */
export function shrunkSize(line: FlexLine, index: number): number | null {
  const sizes = line.items.map((item) => clamp(item, item.base));
  if (outer(line.items, sizes) + line.gaps <= line.room + 0.05) return null;
  const frozen = line.items.map((item, i) => item.shrink === 0 || item.base < sizes[i]);
  const state = { sizes, frozen };
  const initial = lacking(line, state, Number.NEGATIVE_INFINITY);
  for (let pass = 0; pass <= line.items.length && state.frozen.includes(false); pass++) share(line, state, initial);
  const held = line.items.some((item, i) => state.sizes[i] < item.holds - 0.05 && item.holds !== 0);
  return held ? null : state.sizes[index];
}
