import { describe, expect, it } from 'vitest';
import { GRID, gridPlacement } from './gridLayer.ts';

/** Where the dots fall on screen, along one axis: centres of tiles from the layer's corner. */
const dotsFrom = (start: number, tile: number) => [0, 1, 2].map((k) => start + tile / 2 + k * tile);

describe('gridPlacement', () => {
  it('is a tile of 24 world px on screen', () => {
    expect(gridPlacement({ x: 0, y: 0, z: 1 }).tile).toBe(GRID);
    expect(gridPlacement({ x: 0, y: 0, z: 0.5 }).tile).toBe(12);
  });

  it('keeps the layer within one tile up and left of the corner, so it always covers the board', () => {
    for (const x of [-1000.5, -24, -3, 0, 7, 24, 999]) {
      const p = gridPlacement({ x, y: x, z: 1 });
      expect(p.x).toBeGreaterThanOrEqual(-24);
      expect(p.x).toBeLessThanOrEqual(0);
      expect(p.y).toBe(p.x);
    }
  });

  it('puts the dots where a background at the view would, a whole number of tiles along', () => {
    const view = { x: 130, y: -55, z: 0.75 };
    const p = gridPlacement(view);
    const tile = p.tile;
    const background = dotsFrom(view.x, tile);
    for (const d of dotsFrom(p.x, tile)) {
      const tilesAway = (d - background[0]) / tile;
      expect(tilesAway).toBeCloseTo(Math.round(tilesAway), 9);
    }
  });

  it('moves in whole screen pixels at the screen density', () => {
    const p = gridPlacement({ x: 10.3, y: 4.8, z: 1 }, 2);
    expect(p.x * 2).toBe(Math.round(p.x * 2));
    expect(p.y * 2).toBe(Math.round(p.y * 2));
  });
});
