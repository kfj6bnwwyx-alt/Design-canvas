import { describe, expect, it } from 'vitest';
import { showPoint } from './viewTarget.ts';

const area = { width: 1000, height: 600 };

describe('showPoint', () => {
  it('keeps the view when the pin is already in it', () => {
    const view = { x: 0, y: 0, z: 1 };
    expect(showPoint(view, { x: 500, y: 300 }, area)).toBe(view);
  });

  it('centres a pin that is off to the side, at the same zoom', () => {
    const next = showPoint({ x: 0, y: 0, z: 0.5 }, { x: 4000, y: 100 }, area);
    expect(next.z).toBe(0.5);
    // The pin lands in the middle across, and its bubble about the middle down.
    expect(4000 * next.z + next.x).toBeCloseTo(500);
    expect(Math.abs(100 * next.z + next.y - 300)).toBeLessThan(20);
  });

  it('moves for a pin too close to the top edge, where its bubble would be cut', () => {
    const view = { x: 0, y: 0, z: 1 };
    expect(showPoint(view, { x: 500, y: 40 }, area)).not.toBe(view);
  });
});
