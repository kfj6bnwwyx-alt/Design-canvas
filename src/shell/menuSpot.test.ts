import { describe, expect, it } from 'vitest';
import { menuSpot } from './menuSpot.ts';

const view = { width: 1000, height: 600 };

describe('menuSpot', () => {
  it('hangs under its button where there is room', () => {
    expect(menuSpot({ left: 700, top: 100, bottom: 120 }, 220, view, 180)).toEqual({
      left: 700,
      top: 124,
      maxHeight: 468,
    });
  });

  it('opens over its button near the window’s foot, where there is more room', () => {
    expect(menuSpot({ left: 700, top: 500, bottom: 520 }, 220, view, 180)).toEqual({
      left: 700,
      bottom: 104,
      maxHeight: 488,
    });
  });

  it('stays under when what it wants fits, however much room is above', () => {
    expect(menuSpot({ left: 700, top: 480, bottom: 500 }, 80, view, 180).top).toBe(504);
  });

  it('is no taller than the room it is given, and keeps inside the window sideways', () => {
    const spot = menuSpot({ left: 900, top: 200, bottom: 220 }, 400, view, 180);
    expect(spot).toEqual({ left: 812, top: 224, maxHeight: 368 });
    expect(menuSpot({ left: -20, top: 10, bottom: 30 }, 50, view, 180).left).toBe(8);
  });

  it('opens over its button when that side is preferred and it fits, whatever room is under', () => {
    expect(menuSpot({ left: 700, top: 300, bottom: 320 }, 80, view, 180, 'above')).toEqual({
      left: 700,
      bottom: 304,
      maxHeight: 288,
    });
  });

  it('goes the other way where the preferred side has no room for it', () => {
    const button = { left: 700, top: 60, bottom: 80 };
    expect(menuSpot(button, 80, view, 180, 'above')).toEqual(menuSpot(button, 80, view, 180));
    expect(menuSpot(button, 80, view, 180, 'above').top).toBe(84);
    const low = { left: 700, top: 540, bottom: 560 };
    expect(menuSpot(low, 80, view, 180, 'below')).toEqual(menuSpot(low, 80, view, 180));
  });
});
