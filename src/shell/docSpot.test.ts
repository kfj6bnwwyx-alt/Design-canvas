import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { docSpot, screensAbout } from './docSpot.ts';

const board = (over: Partial<Board> = {}): Board => ({
  frames: [
    { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 },
    { id: 'f2', path: '/checkout?step=1', device: 'Mobile', x: 1400, y: 0, name: 'Pay' },
  ],
  notes: [],
  connectors: [],
  ...over,
});

const sizes = { f1: { width: 1280, height: 800 }, f2: { width: 390, height: 844 } };
const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs(a.x - b.x) < 360 && Math.abs(a.y - b.y) < 220;

describe('where a card for an existing document goes', () => {
  it('finds the screens a document is about, by page or by name', () => {
    expect(screensAbout(board().frames, ['/checkout?step=1']).map((f) => f.id)).toEqual(['f2']);
    expect(screensAbout(board().frames, ['pay']).map((f) => f.id)).toEqual(['f2']);
    expect(screensAbout(board().frames, ['/nowhere'])).toEqual([]);
  });

  it('goes to the right of the screens it is about, level with their tops', () => {
    expect(docSpot(board(), sizes, ['/checkout?step=1'], { x: 0, y: 0 })).toEqual({ x: 1400 + 390 + 80, y: 0 });
  });

  it('goes where a new note would, in the middle of the view, when it names no screen on the board', () => {
    expect(docSpot(board(), sizes, [], { x: 5000, y: 5000 })).toEqual({ x: 5000 - 180, y: 5000 - 110 });
  });

  it('moves off anything already there, to the nearest clear spot', () => {
    const taken = board({ docs: [{ id: 'd1', slug: 'a', x: 1870, y: 0, width: 360 }] });
    const spot = docSpot(taken, sizes, ['/checkout?step=1'], { x: 0, y: 0 });
    expect(overlap(spot, { x: 1870, y: 0 })).toBe(false);
    expect(Math.hypot(spot.x - 1870, spot.y)).toBeLessThan(600);
  });

  it('of two clear spots as near, takes the one below', () => {
    const taken = board({ docs: [{ id: 'd1', slug: 'a', x: 4820, y: 4890, width: 360 }] });
    expect(docSpot(taken, sizes, [], { x: 5000, y: 5000 })).toEqual({ x: 4820, y: 4890 + 260 });
  });

  it('does not land on a screen when the view is over one', () => {
    const spot = docSpot(board(), sizes, [], { x: 640, y: 400 });
    const inside = spot.x < 1280 && spot.x + 360 > 0 && spot.y < 800 && spot.y + 220 > -32;
    expect(inside).toBe(false);
  });
});
