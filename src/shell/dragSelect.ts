// Dragging to select text in a field the board draws, such as a note being written. The browser works out where the
// drag ends from what is under the pointer; once the pointer is out on the board that is the board itself, whose place
// comes before the field, so the selection falls back to nothing. Past the field's edge the drag ends at the nearest
// place inside it instead.
//
// The field may be turned and scaled (a note is tilted, and the board zooms), so the pointer is worked out in the
// field's own coordinates: its untransformed box, where "past the right edge" and "level with the second line" mean
// what they say.

export interface Point {
  x: number;
  y: number;
}

/** Where a field's own origin and its unit steps along and down land on screen: a map from its coordinates to the screen's. */
export interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/** The map from the field's coordinates to the screen's, from where its top left, top right and bottom left land. */
export function affineFrom(topLeft: Point, topRight: Point, bottomLeft: Point, width: number, height: number): Affine {
  return {
    a: (topRight.x - topLeft.x) / width,
    b: (topRight.y - topLeft.y) / width,
    c: (bottomLeft.x - topLeft.x) / height,
    d: (bottomLeft.y - topLeft.y) / height,
    e: topLeft.x,
    f: topLeft.y,
  };
}

export const toScreen = (m: Affine, p: Point): Point => ({
  x: m.a * p.x + m.c * p.y + m.e,
  y: m.b * p.x + m.d * p.y + m.f,
});

/** The field's coordinates of a point on screen. Null for a map that flattens (nothing to invert). */
export function toField(m: Affine, p: Point): Point | null {
  const det = m.a * m.d - m.b * m.c;
  if (!det || !Number.isFinite(det)) return null;
  const x = p.x - m.e;
  const y = p.y - m.f;
  return { x: (m.d * x - m.c * y) / det, y: (-m.b * x + m.a * y) / det };
}

/** Which way out of the field a point (in its coordinates) is: above it, below it, or beside it or inside. */
export type Side = 'above' | 'below' | 'level';

export function sideOf(p: Point, height: number): Side {
  if (p.y < 0) return 'above';
  return p.y > height ? 'below' : 'level';
}

/** The point drawn in to `inset` inside the field's box, so it is on the field and not on its edge. */
export function clampInto(p: Point, width: number, height: number, inset = 1): Point {
  const within = (v: number, size: number) => Math.min(Math.max(v, inset), Math.max(inset, size - inset));
  return { x: within(p.x, width), y: within(p.y, height) };
}

/** Whether a point (in the field's coordinates) is out past its box. */
export const outsideBox = (p: Point, width: number, height: number): boolean =>
  p.x < 0 || p.x > width || p.y < 0 || p.y > height;

/** How far in, in the field's px, to try for a place the browser can name a caret at, nearest first. */
export const INSETS = [1, 2, 4, 8];

/** Where in an original selection, as a comparison of a point to its range (-1 before, 0 within, 1 after), to hold. */
export interface Ends {
  /** Which end of the original selection stays put. */
  base: 'start' | 'end';
  /** Whether the other end goes to the pointer's place (else to the original's other end). */
  toCaret: boolean;
}

/**
 * The ends of the selection for a drag that began on a selection (a word or a line from a double or triple click, or
 * just a caret): the whole of it stays, and the drag adds to it, whichever way it goes.
 */
export function endsFor(comparison: number): Ends {
  if (comparison < 0) return { base: 'end', toCaret: true };
  if (comparison > 0) return { base: 'start', toCaret: true };
  return { base: 'start', toCaret: false };
}

interface Caret {
  node: Node;
  offset: number;
}

function caretAt(x: number, y: number): Caret | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const pos = doc.caretPositionFromPoint?.(x, y);
  if (pos) return { node: pos.offsetNode, offset: pos.offset };
  const range = doc.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

/** The field's map to the screen, read off where three marks put at its corners land. Null for a field with no place. */
function fieldMap(field: HTMLElement): { map: Affine; width: number; height: number } | null {
  const host = field.offsetParent;
  const width = field.offsetWidth;
  const height = field.offsetHeight;
  if (!host || !width || !height) return null;
  const marks = [
    [0, 0],
    [width, 0],
    [0, height],
  ].map(([x, y]) => {
    const mark = document.createElement('i');
    mark.style.cssText = `position:absolute;width:0;height:0;pointer-events:none;left:${field.offsetLeft + x}px;top:${field.offsetTop + y}px`;
    host.append(mark);
    return mark;
  });
  const [tl, tr, bl] = marks.map((m) => {
    const r = m.getBoundingClientRect();
    return { x: r.left, y: r.top };
  });
  for (const m of marks) m.remove();
  return { map: affineFrom(tl, tr, bl, width, height), width, height };
}

/** A place in the field's own text to end the selection at for a pointer at `at` out past its edge; null if none. */
function caretFor(field: HTMLElement, at: Point): Caret | null {
  const placed = fieldMap(field);
  const local = placed && toField(placed.map, at);
  if (!placed || !local || !outsideBox(local, placed.width, placed.height)) return null;
  const side = sideOf(local, placed.height);
  if (side !== 'level') return { node: field, offset: side === 'above' ? 0 : field.childNodes.length };
  // Beside the field: the nearest place on the line the pointer is level with.
  for (const inset of INSETS) {
    const inside = toScreen(placed.map, clampInto(local, placed.width, placed.height, inset));
    const found = caretAt(inside.x, inside.y);
    if (found && field.contains(found.node)) return found;
  }
  return { node: field, offset: local.x < 0 ? 0 : field.childNodes.length };
}

/** The selection from the press's own range to `caret`, keeping the whole of that range. */
function reach(original: Range, caret: Caret): void {
  const selection = getSelection();
  if (!selection) return;
  const ends = endsFor(original.comparePoint(caret.node, caret.offset));
  const start = { node: original.startContainer, offset: original.startOffset };
  const end = { node: original.endContainer, offset: original.endOffset };
  const base = ends.base === 'start' ? start : end;
  const extent = ends.toCaret ? caret : end;
  const same =
    selection.anchorNode === base.node &&
    selection.anchorOffset === base.offset &&
    selection.focusNode === extent.node &&
    selection.focusOffset === extent.offset;
  if (!same) selection.setBaseAndExtent(base.node, base.offset, extent.node, extent.offset);
}

/** The press's own selection, once the browser has made it (a caret, or a word or line for a double or triple click). */
function pressedRange(field: HTMLElement): Range | null {
  const selection = getSelection();
  if (!selection?.rangeCount || !selection.anchorNode || !field.contains(selection.anchorNode)) return null;
  return selection.getRangeAt(0).cloneRange();
}

/**
 * From a press in `field`, follow the pointer until it is released, and while it is out past the field's edge keep the
 * selection reaching to the nearest place inside it, with everything the press selected still in it. The browser moves
 * the selection after the move is heard, so this puts it right again when the selection changes. Returns how to stop.
 */
export function followDrag(field: HTMLElement): () => void {
  let at: Point | null = null;
  let original: Range | null = null;
  const changed = () => {
    const caret = at && caretFor(field, at);
    // Until the pointer is out, the press's own selection is the one the drag grows from.
    if (!caret) original ??= pressedRange(field);
    else if (original) reach(original, caret);
  };
  const move = (e: PointerEvent) => {
    if (!(e.buttons & 1)) return stop();
    at = { x: e.clientX, y: e.clientY };
    requestAnimationFrame(changed);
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
