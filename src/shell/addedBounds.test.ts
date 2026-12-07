import { describe, expect, it } from 'vitest';
import { boundsWith, unionBoxes } from './addedBounds.ts';

describe('addedBounds', () => {
  it('unions boxes', () => {
    expect(
      unionBoxes([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 20, y: -5, width: 5, height: 5 },
      ]),
    ).toEqual({
      x: 0,
      y: -5,
      width: 25,
      height: 15,
    });
  });

  it('grows the board’s bounds to hold a box taller than the board counted', () => {
    const bounds = { x: 0, y: 0, width: 800, height: 900 };
    const tall = { x: 0, y: 1558, width: 400, height: 1450 };
    expect(boundsWith(bounds, [tall])).toEqual({ x: 0, y: 0, width: 800, height: 3008 });
  });

  it('is the boxes alone for an empty board, and null for nothing', () => {
    const box = { x: 1, y: 2, width: 3, height: 4 };
    expect(boundsWith(null, [box])).toEqual(box);
    expect(boundsWith(null, [])).toBeNull();
  });
});
