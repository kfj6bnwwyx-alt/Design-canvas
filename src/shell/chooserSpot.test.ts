import { describe, expect, it } from 'vitest';
import { askSpot } from './askTarget.ts';
import { chooserSpot } from './chooserSpot.ts';

const stage = { width: 1200, height: 800 };
const form = { width: 300, height: 200 };
const view = { x: 0, y: 0, z: 1 };

describe('chooserSpot', () => {
  it('opens inside a rectangle with room for it', () => {
    expect(chooserSpot({ x: 100, y: 100, width: 390, height: 400 }, view, stage, form)).toEqual({
      left: 112,
      top: 112,
    });
  });

  it('goes under one too small on screen', () => {
    const box = { x: 100, y: 100, width: 390, height: 400 };
    const far = { x: 0, y: 0, z: 0.25 };
    expect(chooserSpot(box, far, stage, form)).toEqual(askSpot(box, far, stage, form.height));
  });

  it('stays on screen when the rectangle runs off it, clear of the toolbar', () => {
    expect(chooserSpot({ x: -500, y: -600, width: 1440, height: 900 }, view, stage, form)).toEqual({
      left: 12,
      top: 12,
    });
    const low = chooserSpot({ x: 1000, y: 700, width: 768, height: 1024 }, view, stage, form);
    expect(low).toEqual({ left: 888, top: 528 });
  });
});
