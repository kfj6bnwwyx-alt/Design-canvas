// Pan/zoom math for the infinite canvas, plus the device sizes screens use.
// The world (screens and notes, positioned in world px) is drawn with
// `translate(x, y) scale(z)`.

import type { Wheel } from '../shared/input.ts';

export { DEFAULT_DEVICE, DEVICES, type Device, deviceByName } from '../shared/devices.ts';

export interface View {
  x: number;
  y: number;
  z: number;
}

/** Low enough for a row of the most screens a board holds (50 laptops, about 70,000 px) to fit a 1440 px window. */
export const MIN_ZOOM = 0.01;
const MAX_ZOOM = 4;
/** Space above the frame for its label, in world px. */
export const LABEL_SPACE = 28;
const ZOOM_STEPS = [0.02, 0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];

const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Zoom to `z`, keeping the viewport point (px, py) fixed under the cursor. */
export function zoomAt(v: View, px: number, py: number, z: number): View {
  const nz = clamp(z);
  const k = nz / v.z;
  return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, z: nz };
}

/**
 * Wheel/pinch delta to a zoom multiplier. Pinches send small deltas; a mouse
 * wheel notch (~100px) is capped so one notch zooms about 25%.
 */
function wheelFactor(deltaY: number): number {
  return Math.exp(-Math.max(-22, Math.min(22, deltaY)) * 0.01);
}

/** Scroll pans; pinch or ⌘/Ctrl + scroll zooms around the viewport point (px, py). */
export function applyWheel(v: View, w: Wheel, px: number, py: number): View {
  if (w.zoom) return zoomAt(v, px, py, v.z * wheelFactor(w.dy));
  return { ...v, x: v.x - w.dx, y: v.y - w.dy };
}

/** The next preset zoom level up (dir 1) or down (dir -1). */
export function stepZoom(z: number, dir: 1 | -1): number {
  const next = dir > 0 ? ZOOM_STEPS.find((s) => s > z + 1e-3) : [...ZOOM_STEPS].reverse().find((s) => s < z - 1e-3);
  return next ?? (dir > 0 ? MAX_ZOOM : MIN_ZOOM);
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What floats over the viewport's edges, in screen px: the outline on the left, the toolbar along the bottom. */
export interface Insets {
  left: number;
  bottom: number;
}

/** The part of the viewport that is clear and comfortable to look at, as a box in world px. */
export function safeWorld(v: View, vw: number, vh: number, insets: Insets, pad = 40): Box {
  const left = insets.left + pad;
  const top = pad;
  return {
    x: (left - v.x) / v.z,
    y: (top - v.y) / v.z,
    width: Math.max(1, vw - left - pad) / v.z,
    height: Math.max(1, vh - insets.bottom - top - pad) / v.z,
  };
}

/**
 * The view that has `box` in the clear part of the viewport, moved as little as it can: left as it is when the box is
 * there already, panned when it isn't, and zoomed out only when it's too big for the space at this zoom.
 */
export function bringInto(v: View, box: Box, vw: number, vh: number, insets: Insets, pad = 40): View {
  const left = insets.left + pad;
  const right = vw - pad;
  const top = pad;
  const bottom = vh - insets.bottom - pad;
  const z = clamp(
    Math.min(
      v.z,
      Math.max(1, right - left) / Math.max(box.width, 1),
      Math.max(1, bottom - top) / Math.max(box.height, 1),
    ),
  );
  const x = z < v.z ? (left + right) / 2 - (box.x + box.width / 2) * z : v.x;
  const y = z < v.z ? (top + bottom) / 2 - (box.y + box.height / 2) * z : v.y;
  const slide = (at: number, lo: number, hi: number, from: number, size: number) => {
    const edgeLo = from + at * z;
    const edgeHi = edgeLo + size * z;
    if (edgeLo < lo) return from + (lo - edgeLo);
    if (edgeHi > hi) return from - (edgeHi - hi);
    return from;
  };
  if (z < v.z) return { x, y, z };
  return {
    x: slide(box.x, left, right, x, box.width),
    y: slide(box.y, top, bottom, y, box.height),
    z,
  };
}

/** Centre a world-space box in the viewport, scaled to fit with some margin. */
export function fitRect(r: Box, vw: number, vh: number, pad = 40, maxZoom = MAX_ZOOM): View {
  const z = clamp(Math.min(maxZoom, (vw - pad * 2) / Math.max(r.width, 1), (vh - pad * 2) / Math.max(r.height, 1)));
  return { x: vw / 2 - (r.x + r.width / 2) * z, y: vh / 2 - (r.y + r.height / 2) * z, z };
}
