import { describe, expect, it } from 'vitest';
import { applyWheel, bringInto, fitRect, LABEL_SPACE, MIN_ZOOM, safeWorld, stepZoom, zoomAt } from './viewport.ts';

describe('zoomAt', () => {
  it('keeps the point under the cursor fixed', () => {
    const v = { x: 100, y: 50, z: 1 };
    const next = zoomAt(v, 300, 200, 2);
    // World point under (300, 200) before: ((300-100)/1, (200-50)/1) = (200, 150)
    expect((300 - next.x) / next.z).toBeCloseTo(200);
    expect((200 - next.y) / next.z).toBeCloseTo(150);
  });
  it('clamps zoom', () => {
    expect(zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 100).z).toBe(4);
    expect(zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 0).z).toBe(MIN_ZOOM);
  });
});

describe('fitRect with a zoom cap (zoom to fit)', () => {
  it('scales down and centres, never past the cap', () => {
    const frame = { x: 0, y: -LABEL_SPACE, width: 1280, height: 800 + LABEL_SPACE };
    const v = fitRect(frame, 720, 500, 40, 1);
    expect(v.z).toBeCloseTo(0.5);
    expect(v.x).toBeCloseTo(40);
    expect(fitRect({ x: 0, y: 0, width: 100, height: 100 }, 1000, 1000, 40, 1).z).toBe(1);
  });
});

describe('stepZoom', () => {
  it('moves between presets', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.6, 1)).toBe(0.67);
  });

  it('goes down to the floor, and stops there', () => {
    expect(stepZoom(0.1, -1)).toBe(0.05);
    expect(stepZoom(0.05, -1)).toBe(0.02);
    expect(stepZoom(0.02, -1)).toBe(MIN_ZOOM);
    expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  });
});

describe('the zoom floor', () => {
  it('lets the longest row a board holds fit a window: 50 laptops, side by side', () => {
    const row = { x: 0, y: 0, width: 50 * 1280 + 49 * 80, height: 800 };
    const v = fitRect(row, 1440, 900);
    expect(v.z).toBeGreaterThan(MIN_ZOOM);
    expect(row.width * v.z).toBeLessThanOrEqual(1440 - 80 + 1e-6);
    expect(zoomAt(v, 0, 0, 0.0001).z).toBe(MIN_ZOOM);
  });
});

describe('fitRect', () => {
  it('centres a selection and can zoom past 100%', () => {
    const v = fitRect({ x: 100, y: 100, width: 100, height: 50 }, 800, 600, 40);
    expect(v.z).toBe(4);
    expect(400 - (150 * v.z + v.x)).toBeCloseTo(0);
    expect(300 - (125 * v.z + v.y)).toBeCloseTo(0);
  });
});

describe('applyWheel', () => {
  it('pans on scroll and zooms on pinch', () => {
    expect(applyWheel({ x: 0, y: 0, z: 1 }, { dx: 10, dy: 20, zoom: false }, 0, 0)).toEqual({ x: -10, y: -20, z: 1 });
    expect(applyWheel({ x: 0, y: 0, z: 1 }, { dx: 0, dy: -10, zoom: true }, 0, 0).z).toBeGreaterThan(1);
  });
});

describe('bringInto', () => {
  const insets = { left: 0, bottom: 0 };
  const v = { x: 0, y: 0, z: 1 };

  it('leaves the view alone for a box already in the clear part of it', () => {
    expect(bringInto(v, { x: 100, y: 100, width: 200, height: 100 }, 1000, 800, insets)).toEqual(v);
  });

  it('pans the least it can, and does not zoom, for a box that fits at this zoom', () => {
    const out = bringInto({ x: 0, y: 0, z: 2 }, { x: 600, y: 100, width: 200, height: 100 }, 1000, 800, insets);
    expect(out.z).toBe(2);
    // Its right edge ends 40px (the margin) in from the viewport's: 800 * 2 + x = 960.
    expect(out.x).toBe(960 - 1600);
    expect(out.y).toBe(0);
  });

  it('zooms out only as far as the box needs', () => {
    const out = bringInto({ x: 0, y: 0, z: 1 }, { x: 0, y: 0, width: 1920, height: 100 }, 1000, 800, insets);
    expect(out.z).toBeCloseTo((1000 - 80) / 1920);
    // The box is in the clear part, not past the edges.
    expect(out.x + 1920 * out.z).toBeLessThanOrEqual(960 + 1e-6);
    expect(out.x).toBeGreaterThanOrEqual(40 - 1e-6);
  });

  it('keeps a box out from under the outline on the left and the toolbar at the bottom', () => {
    const out = bringInto(v, { x: 10, y: 700, width: 100, height: 100 }, 1000, 800, { left: 270, bottom: 60 });
    expect(out.x + 10).toBeGreaterThanOrEqual(310 - 1e-6);
    expect(out.y + 800).toBeLessThanOrEqual(800 - 60 - 40 + 1e-6);
  });
});

describe('safeWorld', () => {
  it('is the part of the viewport inside the margins and the insets, in world px', () => {
    expect(safeWorld({ x: 100, y: 50, z: 2 }, 1000, 800, { left: 200, bottom: 60 }, 40)).toEqual({
      x: (240 - 100) / 2,
      y: (40 - 50) / 2,
      width: (1000 - 240 - 40) / 2,
      height: (800 - 60 - 40 - 40) / 2,
    });
  });
});
