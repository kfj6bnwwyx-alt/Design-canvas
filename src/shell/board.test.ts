import { describe, expect, it } from 'vitest';
import { boundsOf, FRAME_GAP, placeFrame, samePage, tidyUp, type Board, type FrameModel } from './board.ts';
import { LABEL_SPACE } from './viewport.ts';

const frame = (id: string, x: number, y: number, device = 'Mobile'): FrameModel => ({ id, path: '/', device, x, y });

describe('placeFrame', () => {
  it('goes to the right of the rightmost frame, top-aligned', () => {
    const board: Board = { frames: [frame('a', 0, 40), frame('b', 500, 0)], stickies: [] };
    const f = placeFrame(board, '/about', 'Tablet', {});
    expect(f).toMatchObject({ x: 500 + 390 + FRAME_GAP, y: 0, path: '/about', device: 'Tablet' });
  });
  it('uses the animated size while a frame is resizing', () => {
    const board: Board = { frames: [frame('a', 0, 0)], stickies: [] };
    expect(placeFrame(board, '/', 'Mobile', { a: { width: 1000, height: 800 } }).x).toBe(1000 + FRAME_GAP);
  });
});

describe('samePage', () => {
  it('ignores the hash but not the query', () => {
    expect(samePage('/orders#top', '/orders')).toBe(true);
    expect(samePage('/orders?page=2', '/orders')).toBe(false);
  });
});

describe('tidyUp', () => {
  it('keeps the left-to-right order and spaces frames evenly on one row', () => {
    const tidy = tidyUp([frame('b', 900, 120), frame('a', 10, 30), frame('c', 2000, -50, 'Tablet')]);
    expect(tidy.map((f) => [f.id, f.x, f.y])).toEqual([
      ['b', 10 + 390 + FRAME_GAP, -50],
      ['a', 10, -50],
      ['c', 10 + 2 * (390 + FRAME_GAP), -50],
    ]);
  });
});

describe('boundsOf', () => {
  it('covers frames with their labels and stickies', () => {
    const board: Board = {
      frames: [frame('a', 0, 0)],
      stickies: [{ id: 's', x: 500, y: 900, text: '', color: 'yellow' }],
    };
    expect(boundsOf(board, {})).toEqual({ x: 0, y: -LABEL_SPACE, width: 700, height: 1060 + LABEL_SPACE });
  });
});
