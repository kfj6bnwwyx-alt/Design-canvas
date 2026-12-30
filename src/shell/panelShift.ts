// What the board does as Claude's panel comes or goes and the stage's left edge moves with it: what is on the board
// stays where it is on the window, then slides only as far as uncovers a screen the panel covers.

import type { Size } from './camera.ts';
import { viewShowing } from './outlineFly.ts';
import type { Box, View } from './viewport.ts';

/** What the shift goes by, as last drawn. */
export interface PanelSeen {
  /** Claude's panel is on screen. */
  claude: boolean;
  /** The interface is out of sight. */
  hidden: boolean;
  stepping: boolean;
  /** Whether Claude's panel has opened as it is to begin with, or stayed closed. */
  settled: boolean;
}

/** `settle` is the panel opening by itself as the page loads, where a board nobody has touched is fitted again. */
export type Shift = 'none' | 'shift' | 'settle';

export function shiftFor(before: PanelSeen, now: PanelSeen): Shift {
  if (before.claude === now.claude) return 'none';
  // Hiding and showing fit the board themselves (useFitOnLoad.ts), and stepping holds the camera.
  if (before.hidden !== now.hidden || now.stepping) return 'none';
  return before.settled === now.settled ? 'shift' : 'settle';
}

/** The stage once the panel has moved, and the box of the chosen screen. */
export interface Room extends Size {
  chosen?: Box | null;
}

/** A box as it lies on the stage, in px. */
function onStage(box: Box, view: View) {
  const left = box.x * view.z + view.x;
  const top = box.y * view.z + view.y;
  return { left, top, right: left + box.width * view.z, bottom: top + box.height * view.z };
}

/**
 * How far the panel covers a screen that was clear of the edge before. One wider than the stage is slid until its left
 * edge shows, and it's its right side that is cut.
 */
function covered(box: Box, view: View, moved: number, room: Size): number {
  const at = onStage(box, view);
  const inSight = at.bottom > 0 && at.top < room.height;
  const clear = at.left > -0.5;
  return inSight && clear ? Math.max(moved - at.left, 0) : 0;
}

/** How far the board can slide before the chosen screen leaves the right side; one not whole there doesn't count. */
function spare(chosen: Box | null | undefined, view: View, room: Size): number {
  if (!chosen) return Number.POSITIVE_INFINITY;
  const at = onStage(chosen, view);
  if (at.right > room.width || at.right - at.left > room.width) return Number.POSITIVE_INFINITY;
  return room.width - at.right;
}

/** The view that leaves the board where it was on the window, on a stage whose left edge moved right by `moved` px. */
export const keptView = (view: View, moved: number): View => ({ ...view, x: view.x - moved });

/**
 * The view for a stage whose left edge moved right by `moved` px (below 0, left): first back by as much, then right by
 * the least that leaves no screen partly under the edge. `view` is in the stage as it was, `room` the stage as it is.
 */
export function shiftedView(view: View, moved: number, screens: Box[], room: Room): View {
  const kept = keptView(view, moved);
  if (moved <= 0) return kept;
  const slide = Math.max(0, ...screens.map((s) => covered(s, view, moved, room)));
  return { ...kept, x: kept.x + Math.min(slide, spare(room.chosen, kept, room)) };
}

/**
 * The view that brings `chosen` in where the panels, back from a step through, cut it at a side: across only, by the
 * least that does it, a screen too wide showing its left edge. Null where no side is cut.
 */
export function uncoveredView(view: View, chosen: Box, stage: Size): View | null {
  const to = viewShowing(view, chosen, stage);
  return to && to.x !== view.x ? { ...view, x: to.x } : null;
}
