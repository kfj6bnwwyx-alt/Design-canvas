// How far a pointer may move after a press and still be a click: a hand isn't perfectly still, and a press that
// wobbles by a pixel or two must not become a drag. The board's pan and the drag of things on it share it.

import type { View } from './viewport.ts';

export const CLICK_SLOP = 3;

/** Whether the pointer has gone from where it was pressed far enough that the press is a drag, not a click. */
export const pastSlop = (from: { x: number; y: number }, to: { x: number; y: number }): boolean =>
  Math.hypot(to.x - from.x, to.y - from.y) >= CLICK_SLOP;

/** Whether the board's pan or zoom is not what it was when a press began: the thing under the pointer has to follow. */
export const viewMoved = (was: View, now: View): boolean => was.x !== now.x || was.y !== now.y || was.z !== now.z;
