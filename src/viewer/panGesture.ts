// A press that moves this far is a drag, and takes the pointer; one that doesn't is a click, and goes on to what's under it.

export const DRAG_SLOP = 4;

export const isDrag = (from: { x: number; y: number }, to: { x: number; y: number }): boolean =>
  Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_SLOP;
