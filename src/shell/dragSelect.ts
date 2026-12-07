// Dragging to select text in a field the board draws, such as a note being written. The browser works out where the
// drag ends from what is under the pointer; once the pointer is out on the board that is the board itself, whose place
// comes before the field, so the selection falls back to nothing. Past the field's edge the drag ends at the nearest
// place inside it instead.

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The point nearest `p` inside `rect`, drawn in by `inset` so it is on the field and not on its edge. */
export function clampInto(p: { x: number; y: number }, rect: Rect, inset = 1): { x: number; y: number } {
  const within = (v: number, lo: number, hi: number) =>
    Math.min(Math.max(v, lo + inset), Math.max(lo + inset, hi - inset));
  return { x: within(p.x, rect.left, rect.right), y: within(p.y, rect.top, rect.bottom) };
}

/** Which end of a field's text a point out past the rect is toward: above it, or left of its line, is the start. */
export function sideOf(p: { x: number; y: number }, r: Rect): 'start' | 'end' {
  if (p.y < r.top) return 'start';
  return p.y <= r.bottom && p.x < r.left ? 'start' : 'end';
}

/** Whether `p` is out past the rect. */
export const outside = (p: { x: number; y: number }, r: Rect): boolean =>
  p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom;

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return { node: pos.offsetNode, offset: pos.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

interface Anchor {
  node: Node;
  offset: number;
}

/** Reach the selection from `anchor` to the nearest place in `field` to the pointer at `at`, if it isn't there already. */
function reachInto(field: HTMLElement, at: { x: number; y: number }, anchor: Anchor): void {
  const rect = field.getBoundingClientRect();
  if (!outside(at, rect)) return;
  const inside = clampInto(at, rect);
  const selection = getSelection();
  if (!selection) return;
  // Where the browser puts it when it can; at the field's start or end when what it finds is out of the field.
  const found = caretAt(inside.x, inside.y);
  const caret =
    found && field.contains(found.node)
      ? found
      : { node: field as Node, offset: sideOf(at, rect) === 'start' ? 0 : field.childNodes.length };
  if (selection.focusNode === caret.node && selection.focusOffset === caret.offset) return;
  selection.setBaseAndExtent(anchor.node, anchor.offset, caret.node, caret.offset);
}

/**
 * From a press in `field`, follow the pointer until it is released, and while it is out past the field's edge keep the
 * selection reaching to the nearest place inside it. The browser moves the selection after the move is heard, so this
 * puts it right again when the selection changes. Returns how to stop.
 */
export function followDrag(field: HTMLElement): () => void {
  let at: { x: number; y: number } | null = null;
  const move = (e: PointerEvent) => {
    if (!(e.buttons & 1)) return stop();
    at = { x: e.clientX, y: e.clientY };
    requestAnimationFrame(changed);
  };
  let anchor: Anchor | null = null;
  const changed = () => {
    const selection = getSelection();
    // The press's own place, taken once the browser has put the caret there and before the pointer is out.
    if (
      !anchor &&
      selection?.anchorNode &&
      field.contains(selection.anchorNode) &&
      (!at || !outside(at, field.getBoundingClientRect()))
    )
      anchor = { node: selection.anchorNode, offset: selection.anchorOffset };
    if (at && anchor) reachInto(field, at, anchor);
  };
  const stop = () => {
    requestAnimationFrame(changed);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', stop, true);
    window.removeEventListener('pointercancel', stop, true);
    document.removeEventListener('selectionchange', changed);
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', stop, true);
  window.addEventListener('pointercancel', stop, true);
  document.addEventListener('selectionchange', changed);
  return stop;
}
