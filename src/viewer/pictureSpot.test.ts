import { describe, expect, it } from 'vitest';
import { elementUnder, pictureScale, screenSpot, toPicture } from './pictureSpot.ts';
import { snapshot } from './testSnapshot.ts';

const screen = { width: 400, height: 800 };

describe('screenSpot', () => {
  it('gives the pointer in the screen’s px at the board’s own size', () => {
    expect(screenSpot({ x: 150, y: 70 }, { left: 100, top: 20, width: 400 }, screen)).toEqual({ x: 50, y: 50 });
  });

  it('undoes the board’s zoom, whatever it is', () => {
    for (const z of [0.25, 0.5, 1, 2, 3.5]) {
      const rect = { left: 100, top: 20, width: 400 * z };
      const at = screenSpot({ x: 100 + 50 * z, y: 20 + 120 * z }, rect, screen);
      expect(at.x).toBeCloseTo(50);
      expect(at.y).toBeCloseTo(120);
    }
  });
});

describe('pictureScale', () => {
  it('is 1 for a picture as wide as its screen, and the ratio when they differ', () => {
    expect(pictureScale(screen, { width: 400, height: 800 })).toBe(1);
    expect(pictureScale(screen, { width: 800, height: 1600 })).toBe(0.5);
  });

  it('is 1 when a size is nothing', () => {
    expect(pictureScale(screen, { width: 0, height: 0 })).toBe(1);
  });
});

describe('toPicture', () => {
  it('goes from the screen’s px to the picture’s', () => {
    expect(toPicture({ x: 50, y: 100 }, 0.5)).toEqual({ x: 100, y: 200 });
  });
});

describe('elementUnder', () => {
  const page = snapshot({ id: 'page', tag: 'main', rect: { x: 0, y: 0, width: 400, height: 800 } });
  const button = snapshot({ id: 'btn', rect: { x: 100, y: 200, width: 160, height: 48 } });
  const elements = [page, button];

  it('finds the smallest box holding the point', () => {
    expect(elementUnder(elements, { x: 150, y: 220 }, screen, { width: 400, height: 800 })?.id).toBe('btn');
    expect(elementUnder(elements, { x: 5, y: 5 }, screen, { width: 400, height: 800 })?.id).toBe('page');
  });

  it('reads the point in the picture’s px when the picture is not drawn at its own size', () => {
    // A picture twice the screen's width: a point at 75,110 on the screen is 150,220 in the picture.
    const twice = [page, snapshot({ id: 'btn', rect: { x: 100, y: 200, width: 160, height: 48 } })];
    expect(elementUnder(twice, { x: 75, y: 110 }, screen, { width: 800, height: 1600 })?.id).toBe('btn');
  });

  it('finds nothing without elements, or outside them', () => {
    expect(elementUnder(null, { x: 1, y: 1 }, screen, screen)).toBeNull();
    expect(elementUnder([button], { x: 1, y: 1 }, screen, screen)).toBeNull();
  });
});
