import { describe, expect, it } from 'vitest';
import { dragDelta } from './dragPoint.ts';

const stage = { left: 40, top: 60 };

describe('dragDelta', () => {
  it('is the pointer’s move over the zoom while the view stays', () => {
    const view = { x: 13, y: -7, z: 0.3 };
    expect(dragDelta({ at: { x: 100, y: 100 }, view }, { at: { x: 130, y: 70 }, view }, stage)).toEqual({
      x: 30 / 0.3,
      y: -30 / 0.3,
    });
  });

  it('keeps the thing under a still pointer when the board pans under it', () => {
    const at = { x: 500, y: 400 };
    // The board moved 200px left on screen: the pointer is 200px further right on it, at zoom 0.5 that's 400 world px.
    const d = dragDelta({ at, view: { x: 0, y: 0, z: 0.5 } }, { at, view: { x: -200, y: 0, z: 0.5 } }, stage);
    expect(d).toEqual({ x: 400, y: 0 });
  });

  it('and when it zooms under it, about any point', () => {
    const at = { x: 540, y: 460 };
    // World point under the pointer: (540 - 40 - 0) / 1 = 500 before; after a zoom to 2 about it, still 500.
    const d = dragDelta({ at, view: { x: 0, y: 0, z: 1 } }, { at, view: { x: -500, y: -400, z: 2 } }, stage);
    expect(d).toEqual({ x: 0, y: 0 });
  });
});
