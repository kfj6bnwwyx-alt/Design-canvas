// The camera for stepping through a board: how one screen's box is shown on the stage, and how far it can be moved.
// Boxes are in world px; views and areas are in stage px.

import { type Box, MIN_ZOOM, type View } from '../model/viewport.ts';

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

export const hasOutlineRoom = (stage: { width: number }): boolean => stage.width >= WIDE_STAGE;

/** Whether there is any room to show a screen in: not on a stage that isn't laid out yet, or is a sliver. */
export const hasRoom = (area: Area): boolean => area.width > 0 && area.height > 0;

export function stepArea(stage: { width: number; height: number }): Area {
  const left = hasOutlineRoom(stage) ? OUTLINE_ROOM : MARGIN;
  return { left, top: MARGIN, width: stage.width - left - MARGIN, height: stage.height - MARGIN - BAR_ROOM };
}

/**
 * The view a step starts with: at 100% at most, small enough for the screen's width and its device's height, centred
 * across. A screen that fits is centred down; a taller page starts at its top.
 */
export function viewOfStep(box: Box, deviceHeight: number, area: Area): View {
  const fit = Math.min(1, area.width / box.width, area.height / Math.min(box.height, deviceHeight));
  const z = Math.max(MIN_ZOOM, fit);
  const spare = Math.max(0, area.height - box.height * z);
  return {
    x: area.left + (area.width - box.width * z) / 2 - box.x * z,
    y: area.top + spare / 2 - box.y * z,
    z,
  };
}

/** `view` as far up or down as a step can be: at the step's place across, and between the ends of a tall page. */
function within(view: View, step: View, box: Box, area: Area): View {
  const height = box.height * step.z;
  if (height <= area.height) return step;
  const atTop = area.top - box.y * step.z;
  const atBottom = atTop + area.height - height;
  return { ...step, y: Math.min(atTop, Math.max(atBottom, view.y)) };
}

/** The camera's spring keeps a zoom as its logarithm, so one that comes back from it may be out in its last digit. */
const sameZoom = (a: number, b: number): boolean => Math.abs(a - b) <= b * 1e-9;

/**
 * The view to take when something asks to move to `want`: a step only moves up and down, and only as far as a page
 * taller than the area goes. A move to another zoom is ignored, keeping `now`, or `step` if `now` is at another too.
 */
export function heldView(want: View, now: View, step: View, box: Box, area: Area): View {
  if (sameZoom(want.z, step.z)) return within(want, step, box, area);
  return sameZoom(now.z, step.z) ? within(now, step, box, area) : step;
}

/**
 * Which moves of a held camera are the step's own (scrolling, and going to a step). The board's others can be at the
 * step's zoom too, bringing something into view for one, and mustn't move the page.
 */
export class OwnMoves {
  private own = false;

  run(move: () => void): void {
    this.own = true;
    try {
      move();
    } finally {
      this.own = false;
    }
  }

  /** What was asked for, if it's the step asking; else where the camera already is. */
  asked(want: View, now: View): View {
    return this.own ? want : now;
  }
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
