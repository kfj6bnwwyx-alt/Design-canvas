import { describe, expect, it } from 'vitest';
import { boardMoved, dragDelta } from './dragPoint.ts';

const stage = { left: 40, top: 60 };
const spot = (at: { x: number; y: number }, view: { x: number; y: number; z: number }, on = stage) => ({
  at,
  view,
  stage: on,
});

describe('dragDelta', () => {
  it('is the pointer’s move over the zoom while the view stays', () => {
    const view = { x: 13, y: -7, z: 0.3 };
    expect(dragDelta(spot({ x: 100, y: 100 }, view), spot({ x: 130, y: 70 }, view))).toEqual({
      x: 30 / 0.3,
      y: -30 / 0.3,
    });
  });

  it('keeps the thing under a still pointer when the board pans under it', () => {
    const at = { x: 500, y: 400 };
    // The board moved 200px left on screen: the pointer is 200px further right on it, at zoom 0.5 that's 400 world px.
    const d = dragDelta(spot(at, { x: 0, y: 0, z: 0.5 }), spot(at, { x: -200, y: 0, z: 0.5 }));
    expect(d).toEqual({ x: 400, y: 0 });
  });

  it('and when it zooms under it, about any point', () => {
    const at = { x: 540, y: 460 };
    // World point under the pointer: (540 - 40 - 0) / 1 = 500 before; after a zoom to 2 about it, still 500.
    const d = dragDelta(spot(at, { x: 0, y: 0, z: 1 }), spot(at, { x: -500, y: -400, z: 2 }));
    expect(d).toEqual({ x: 0, y: 0 });
  });

  it('is nothing when the stage and the view shift together, as a panel coming holds the board still', () => {
    const at = { x: 500, y: 400 };
    // Claude's panel comes: the stage starts 320 further right and the view goes back by as much.
    const before = spot(at, { x: 123.4, y: 0, z: 0.3 });
    const after = spot(at, { x: 123.4 - 320, y: 0, z: 0.3 }, { left: 360, top: 60 });
    expect(dragDelta(before, after)).toEqual({ x: 0, y: 0 });
    expect(boardMoved(before, after)).toBe(false);
  });

  it('and the pointer’s move alone when it also moves', () => {
    const before = spot({ x: 500, y: 400 }, { x: 0, y: 0, z: 0.5 });
    const after = spot({ x: 530, y: 400 }, { x: -320, y: 0, z: 0.5 }, { left: 360, top: 60 });
    expect(dragDelta(before, after)).toEqual({ x: 60, y: 0 });
  });

  it('knows the board moved on the window when only one of the two did', () => {
    const view = { x: 0, y: 0, z: 1 };
    const at = { x: 0, y: 0 };
    expect(boardMoved(spot(at, view), spot(at, view, { left: 360, top: 60 }))).toBe(true);
    expect(boardMoved(spot(at, view), spot(at, { ...view, x: 5 }))).toBe(true);
  });
});
