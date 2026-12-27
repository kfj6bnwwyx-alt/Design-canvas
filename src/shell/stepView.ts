// The camera for stepping through a board: how one screen's box is shown on the stage, and how far it can be moved.
// Boxes are in world px; views and areas are in stage px.

import type { Box, View } from './viewport.ts';

/** The part of the stage the screen may use, in stage px. */
export interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A stage this wide or wider keeps room at its left for the outline. */
const WIDE_STAGE = 900;
const OUTLINE_ROOM = 264;
const MARGIN = 24;
/** Room below for the bar with the step's controls. */
const BAR_ROOM = 80;

export function stepArea(stage: { width: number; height: number }): Area {
  const left = stage.width >= WIDE_STAGE ? OUTLINE_ROOM : MARGIN;
  return { left, top: MARGIN, width: stage.width - left - MARGIN, height: stage.height - MARGIN - BAR_ROOM };
}

/**
 * The view a step starts with: at 100% at most, small enough for the screen's width and its device's height, centred
 * across. A screen that fits is centred down; a taller page starts at its top.
 */
export function viewOfStep(box: Box, deviceHeight: number, area: Area): View {
  const z = Math.min(1, area.width / box.width, area.height / Math.min(box.height, deviceHeight));
  const spare = Math.max(0, area.height - box.height * z);
  return {
    x: area.left + (area.width - box.width * z) / 2 - box.x * z,
    y: area.top + spare / 2 - box.y * z,
    z,
  };
}

/**
 * The view to take when something asks to move to `want`: a step only moves up and down, and only as far as a page
 * taller than the area goes. A move to another zoom is ignored, keeping `now`, or `step` if `now` is at another too.
 */
export function heldView(want: View, now: View, step: View, box: Box, area: Area): View {
  if (want.z !== step.z) return now.z === step.z ? now : step;
  const height = box.height * step.z;
  if (height <= area.height) return step;
  const atTop = area.top - box.y * step.z;
  const atBottom = atTop + area.height - height;
  return { ...step, y: Math.min(atTop, Math.max(atBottom, want.y)) };
}

/** The box as it lies on the stage in this view. */
export function holeOf(box: Box, view: View): Box {
  return {
    x: box.x * view.z + view.x,
    y: box.y * view.z + view.y,
    width: box.width * view.z,
    height: box.height * view.z,
  };
}
