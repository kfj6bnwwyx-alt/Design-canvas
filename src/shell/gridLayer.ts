// The board's dot grid, drawn by one layer the compositor moves, so a pan doesn't paint it again.
import type { View } from './viewport.ts';

/** World px between dots. */
export const GRID = 24;
/** The largest tile on screen (at the most zoom): the layer is this much bigger than the board, so it always covers it. */
export const GRID_MAX_TILE = GRID * 4;

export interface GridPlacement {
  /** The tile on screen, in px. */
  tile: number;
  /** Where the layer sits, in px: within one tile left of and above the board's corner. */
  x: number;
  y: number;
}

/** `v` taken into [0, m). */
const wrap = (v: number, m: number) => ((v % m) + m) % m;

/** Rounded to the screen's own pixels, as a background is, so the dots stay sharp while the layer moves. */
const snap = (v: number, density: number) => Math.round(v * density) / density;

/**
 * Where the grid's layer goes for this view. It's tiled from its own corner, so moving it by the view, modulo a tile,
 * puts the dots where a background at the view's position would: at the centre of every tile from (view.x, view.y).
 */
export function gridPlacement(view: View, density = 1): GridPlacement {
  const tile = GRID * view.z;
  return { tile, x: snap(wrap(view.x, tile) - tile, density), y: snap(wrap(view.y, tile) - tile, density) };
}
