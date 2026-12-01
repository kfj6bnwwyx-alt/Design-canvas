// Bringing a pin into view without more motion than needed.

import type { Size } from '../shell/camera.ts';
import type { View } from '../shell/viewport.ts';

/** A pin is a bubble standing on its point. */
const PIN_HEIGHT = 26;
const MARGIN = 64;

/**
 * The view that shows a world point: the same one when its pin is already well inside the area, else the same zoom
 * with the pin in the middle.
 */
export function showPoint(view: View, point: { x: number; y: number }, area: Size, margin = MARGIN): View {
  const x = view.x + point.x * view.z;
  const y = view.y + point.y * view.z;
  const inside = x >= margin && x <= area.width - margin && y - PIN_HEIGHT >= margin && y <= area.height - margin;
  if (inside) return view;
  return {
    z: view.z,
    x: area.width / 2 - point.x * view.z,
    y: area.height / 2 - (point.y - PIN_HEIGHT / 2 / view.z) * view.z,
  };
}
