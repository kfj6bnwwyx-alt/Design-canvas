import { describe, expect, it } from 'vitest';
import { MIN_ZOOM } from '../shell/viewport.ts';
import { firstTwo, pairInViewport, pinchView } from './pinchGesture.ts';

const v = { x: 10, y: 20, z: 1 };

describe('pinchView', () => {
  it('zooms by how much the gap grew, keeping the world point under the midpoint still', () => {
    const next = pinchView(
      v,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 50, y: 100 },
        { x: 250, y: 100 },
      ],
    );
    expect(next.z).toBeCloseTo(2);
    expect((150 - v.x) / v.z).toBeCloseTo((150 - next.x) / next.z);
    expect((100 - v.y) / v.z).toBeCloseTo((100 - next.y) / next.z);
  });

  it('pans with the midpoint when the gap is unchanged', () => {
    const next = pinchView(
      v,
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      [
        { x: 30, y: 40 },
        { x: 130, y: 40 },
      ],
    );
    expect(next).toEqual({ x: 40, y: 60, z: 1 });
  });

  it('carries the world point under the midpoint along with it while zooming', () => {
    const next = pinchView(
      v,
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      [
        { x: 100, y: 50 },
        { x: 100, y: 50 },
      ],
    );
    expect(next.z).toBeCloseTo(MIN_ZOOM);
    expect((100 - next.x) / next.z).toBeCloseTo((50 - v.x) / v.z);
    expect((50 - next.y) / next.z).toBeCloseTo((0 - v.y) / v.z);
  });

  it('stays within the zoom limits', () => {
    const out = pinchView(
      v,
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
      ],
    );
    expect(out.z).toBe(4);
  });

  it('only pans when the fingers start on one spot', () => {
    const next = pinchView(
      v,
      [
        { x: 5, y: 5 },
        { x: 5, y: 5 },
      ],
      [
        { x: 8, y: 5 },
        { x: 8, y: 5 },
      ],
    );
    expect(next).toEqual({ x: 13, y: 20, z: 1 });
  });
});

describe('firstTwo', () => {
  it('needs two touches, and takes the first two', () => {
    expect(firstTwo(new Map([[1, { x: 0, y: 0 }]]))).toBeUndefined();
    const three = new Map([
      [1, { x: 0, y: 0 }],
      [2, { x: 1, y: 1 }],
      [3, { x: 2, y: 2 }],
    ]);
    expect(firstTwo(three)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
  });
});

describe('pairInViewport', () => {
  it('counts from the viewport corner', () => {
    expect(
      pairInViewport(
        [
          { x: 110, y: 70 },
          { x: 130, y: 90 },
        ],
        { left: 100, top: 50 },
      ),
    ).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ]);
  });

  it('leaves the points as they are with no viewport', () => {
    const pair = [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ] as const;
    expect(pairInViewport(pair, undefined)).toEqual(pair);
  });
});
