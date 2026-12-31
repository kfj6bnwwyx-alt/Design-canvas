import { describe, expect, it } from 'vitest';
import { headingBoxAt } from '../model/headings.ts';
import type { Box } from '../model/viewport.ts';
import { fitRect, MIN_ZOOM } from '../model/viewport.ts';
import { fitWithHeadings } from './fitWithHeadings.ts';

const WINDOW = { w: 1000, h: 700 };
const fitting = (b: Box) => fitRect(b, WINDOW.w, WINDOW.h, 40, 1);
const screens: Box = { x: 0, y: 0, width: 20000, height: 8000 };
const heading = { x: -80, y: 100, text: 'Marketing site', size: 'l' as const, align: 'right' as const };

const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};
const boundsAt = (z?: number): Box =>
  union(screens, z === undefined ? { x: heading.x - 500, y: 100, width: 500, height: 150 } : headingBoxAt(heading, z));

describe('fitWithHeadings', () => {
  it('is today’s fit when nothing depends on the zoom', () => {
    expect(fitWithHeadings(() => screens, fitting)).toEqual(fitting(screens));
  });

  it('settles, and contains the heading at the zoom it gives', () => {
    const v = fitWithHeadings(boundsAt, fitting);
    expect(v).not.toBeNull();
    if (!v) return;
    const box = headingBoxAt(heading, v.z);
    expect(box.x * v.z + v.x).toBeGreaterThanOrEqual(-0.5);
    expect(v.z).toBeLessThan(fitting(screens).z);
    // Fitting again at that zoom gives the same zoom.
    expect(fitting(boundsAt(v.z)).z).toBeCloseTo(v.z, 3);
  });

  it('never gives a bigger zoom than today’s', () => {
    const v = fitWithHeadings(boundsAt, fitting);
    expect(v?.z ?? 1).toBeLessThanOrEqual((fitting(boundsAt()) as { z: number }).z);
  });

  it('stops at the zoom floor, the screens centred, when headings alone are wider than the window', () => {
    const wide: Box = { x: 0, y: 0, width: 100, height: 100 };
    const huge = { ...heading, text: 'x'.repeat(80), x: 50 };
    const at = (z?: number) =>
      union(wide, z === undefined ? { x: -40, y: 0, width: 40, height: 40 } : headingBoxAt(huge, z));
    const narrow = (b: Box) => fitRect(b, 60, 60, 10, 1);
    const v = fitWithHeadings(at, narrow, wide);
    expect(v?.z).toBe(MIN_ZOOM);
    const middleX = 50 * MIN_ZOOM + (v?.x ?? 0);
    expect(middleX).toBeCloseTo(30 * 1, 0);
  });

  it('is null before the viewport is laid out', () => {
    expect(fitWithHeadings(() => null, fitting)).toBeNull();
    expect(
      fitWithHeadings(
        () => screens,
        () => null,
      ),
    ).toBeNull();
  });
});
