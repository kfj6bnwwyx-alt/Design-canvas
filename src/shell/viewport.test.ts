import { describe, expect, it } from 'vitest';
import { fitView, LABEL_SPACE, stepZoom, zoomAt } from './viewport.ts';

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
    expect(zoomAt({ x: 0, y: 0, z: 1 }, 0, 0, 0).z).toBe(0.1);
  });
});

describe('fitView', () => {
  it('scales down and centres, never scales up', () => {
    const d = { name: 'Laptop', width: 1280, height: 800 };
    const v = fitView(d, 720, 500, 40);
    expect(v.z).toBeCloseTo(0.5);
    expect(v.x).toBeCloseTo(40);
    expect(fitView({ name: 'm', width: 100, height: 100 }, 1000, 1000).z).toBe(1);
    const tall = fitView(d, 2000, 2000);
    expect(tall.y - LABEL_SPACE).toBeCloseTo((2000 - 800 - LABEL_SPACE) / 2);
  });
});

describe('stepZoom', () => {
  it('moves between presets', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.6, 1)).toBe(0.67);
  });
});
