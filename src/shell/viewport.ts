// Pan/zoom math for the infinite canvas. The world (holding the device frame
// at its origin) is drawn with `translate(x, y) scale(z)`.

import type { Wheel } from '../shared/input.ts';

export interface View {
  x: number;
  y: number;
  z: number;
}

export interface Device {
  name: string;
  width: number;
  height: number;
  /** The viewport range this device stands for, for breakpoint-scoped edits. */
  media: string;
}

export const DEVICES: Device[] = [
  { name: 'Desktop', width: 1440, height: 900, media: '(min-width: 1440px)' },
  { name: 'Laptop', width: 1280, height: 800, media: '(min-width: 1280px) and (max-width: 1439.98px)' },
  { name: 'Tablet', width: 768, height: 1024, media: '(min-width: 768px) and (max-width: 1279.98px)' },
  { name: 'Mobile', width: 390, height: 844, media: '(max-width: 767.98px)' },
];

/** New screens start at this size. */
export const DEFAULT_DEVICE: Device = DEVICES[1];

/** A device by name; unknown names (e.g. from an older saved board) get the default. */
export function deviceByName(name: string | undefined): Device {
  return DEVICES.find((d) => d.name === name) ?? DEFAULT_DEVICE;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
/** Space above the frame for its label, in world px. */
export const LABEL_SPACE = 28;
const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];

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
export function wheelFactor(deltaY: number): number {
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

/** Centre a world-space box in the viewport, scaled to fit with some margin. */
export function fitRect(r: Box, vw: number, vh: number, pad = 40, maxZoom = MAX_ZOOM): View {
  const z = clamp(Math.min(maxZoom, (vw - pad * 2) / Math.max(r.width, 1), (vh - pad * 2) / Math.max(r.height, 1)));
  return { x: vw / 2 - (r.x + r.width / 2) * z, y: vh / 2 - (r.y + r.height / 2) * z, z };
}

/** Zoom to fit the frame and its label, never past 100%. */
export function fitView(device: Device, vw: number, vh: number, pad = 40): View {
  return fitRect({ x: 0, y: -LABEL_SPACE, width: device.width, height: device.height + LABEL_SPACE }, vw, vh, pad, 1);
}
