// Pan/zoom math for the infinite canvas. The world (holding the device frame
// at its origin) is drawn with `translate(x, y) scale(z)`.

export interface View {
  x: number;
  y: number;
  z: number;
}

export interface Device {
  name: string;
  width: number;
  height: number;
}

export const DEVICES: Device[] = [
  { name: 'Desktop', width: 1440, height: 900 },
  { name: 'Laptop', width: 1280, height: 800 },
  { name: 'Tablet', width: 768, height: 1024 },
  { name: 'Mobile', width: 390, height: 844 },
];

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

/** Wheel/pinch delta to a zoom multiplier; pinches send small deltas, wheels large ones. */
export function wheelFactor(deltaY: number): number {
  return Math.exp(-Math.max(-50, Math.min(50, deltaY)) * 0.01);
}

/** The next preset zoom level up (dir 1) or down (dir -1). */
export function stepZoom(z: number, dir: 1 | -1): number {
  const next = dir > 0 ? ZOOM_STEPS.find((s) => s > z + 1e-3) : [...ZOOM_STEPS].reverse().find((s) => s < z - 1e-3);
  return next ?? (dir > 0 ? MAX_ZOOM : MIN_ZOOM);
}

/** Centre the frame in the viewport, scaled down (never up) to fit with some margin. */
export function fitView(device: Device, vw: number, vh: number, pad = 40): View {
  const h = device.height + LABEL_SPACE;
  const z = clamp(Math.min(1, (vw - pad * 2) / device.width, (vh - pad * 2) / h));
  return { x: (vw - device.width * z) / 2, y: (vh - h * z) / 2 + LABEL_SPACE * z, z };
}
