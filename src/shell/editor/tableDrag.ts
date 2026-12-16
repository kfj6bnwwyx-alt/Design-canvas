// What dragging a row or a column of a table means, apart from the page: the slot a pointer is over, and where the
// line that shows the drop goes. Spans are the rows' (or columns') extents on one axis, in order.

export interface Span {
  start: number;
  end: number;
}

/**
 * The slot the pointer at `pos` is over: the one whose span holds it, and for a pointer beyond the first or last, that
 * one. Never before `min` (the head row, which no row goes above).
 */
export function slotAt(spans: Span[], pos: number, min = 0): number {
  const found = spans.findIndex((s) => pos < s.end);
  const slot = found === -1 ? spans.length - 1 : found;
  return Math.max(min, slot);
}

/** The line showing a drop: the far edge of the slot the thing lands in, so it shows the thing going past it. */
export function dropEdge(spans: Span[], from: number, to: number): number {
  const slot = spans[to];
  if (!slot) return 0;
  return to > from ? slot.end : slot.start;
}
