// What a rectangle dragged on the board becomes: a screen of a device's width and, unless it was let go near the
// device's own height, a height of its own (SPEC.md section 1b).

import { clampFrameHeight } from '../model/board.ts';
import type { Point } from '../model/shapes.ts';
import { type Box, DEVICES, type Device, deviceByName } from '../model/viewport.ts';

/** Screen px within which a dragged height is the device's own, and the screen follows its page as any other does. */
const HEIGHT_SNAP = 16;
/** Under this many screen px either way, a drag is a click. */
const MIN_DRAG = 24;

/** A screen as it was drawn: where it goes and at what size, not yet on the board. */
export interface Drawn {
  /** The screen's own box in world px, its name not counted. */
  box: Box;
  device: string;
  /** Set when the screen keeps a height of its own. */
  height?: number;
}

const NARROW_FIRST = [...DEVICES].sort((a, b) => a.width - b.width);

/** The device whose width is nearest `width`, the narrower of two at the middle. */
export function deviceForWidth(width: number): Device {
  return NARROW_FIRST.reduce((best, d) => (Math.abs(d.width - width) < Math.abs(best.width - width) ? d : best));
}

/** The screen at this device and height (none: the device's), its pressed corner at `anchor`. */
function drawnAt(anchor: Point, toLeft: boolean, up: boolean, device: string, height?: number): Drawn {
  const d = deviceByName(device);
  const tall = height ?? d.height;
  const x = Math.round(anchor.x) - (toLeft ? d.width : 0);
  const y = Math.round(anchor.y) - (up ? tall : 0);
  return { box: { x, y, width: d.width, height: tall }, device, ...(height !== undefined && { height }) };
}

/** The screen a drag from `anchor` to `point` (world px) draws at zoom `z`, and whether it's too small to be meant. */
export function snapDrawn(anchor: Point, point: Point, z: number): Drawn & { tooSmall: boolean } {
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const device = deviceForWidth(Math.abs(dx));
  const dragged = Math.abs(dy);
  const own = Math.abs(dragged - device.height) * z <= HEIGHT_SNAP;
  return {
    ...drawnAt(anchor, dx < 0, dy < 0, device.name, own ? undefined : clampFrameHeight(dragged)),
    tooSmall: Math.abs(dx) * z < MIN_DRAG || dragged * z < MIN_DRAG,
  };
}

/** A screen of a size chosen by name, its top left at `anchor`: one that wasn't dragged out. */
export const drawnFrom = (anchor: Point, { device, height }: { device: string; height?: number }): Drawn =>
  drawnAt(anchor, false, false, device, height);

/** What the ghost says of the screen being drawn. */
export const drawnLabel = ({ box, device }: Drawn): string => `${device} · ${box.width} × ${box.height}`;
