import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { deviceByName, LABEL_SPACE } from '../model/viewport.ts';
import { boundsWith, placedBox, unionBoxes } from './addedBounds.ts';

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

describe('placedBox', () => {
  const board = {
    frames: [{ id: 'a', path: '/long', device: 'Mobile', x: 0, y: 0 }],
    notes: [],
    connectors: [],
  } as unknown as Board;
  const frame = { id: 'b', path: '/long', device: 'Mobile', x: 500, y: 20 };

  it('takes the height the page is known to have, not the device’s', () => {
    const box = placedBox(board, frame, { a: { width: 390, height: 2192 } });
    expect(box).toEqual({ x: 500, y: 20 - LABEL_SPACE, width: 390, height: 2192 + LABEL_SPACE });
  });

  it('takes its own height if it has one, and the device’s for a page not on the board', () => {
    expect(placedBox(board, { ...frame, height: 600 }, {}).height).toBe(600 + LABEL_SPACE);
    expect(placedBox(board, { ...frame, path: '/new' }, {}).height).toBe(deviceByName('Mobile').height + LABEL_SPACE);
  });
});
