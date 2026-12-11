import { describe, expect, it } from 'vitest';
import type { PublishedEnd } from '../shared/published.ts';
import type { Board } from '../shell/board.ts';
import { endsToFollow, lineBoxes } from './lineBoxes.ts';

const element = { page: '/cards', selector: 'main > button', text: 'Freeze', html: '<button>Freeze</button>' };
const board: Board = {
  frames: [
    { id: 'f_pic', path: '/cards', device: 'Laptop', x: 100, y: 50 },
    { id: 'f_live', path: '/cards', device: 'Laptop', x: 2000, y: 50 },
  ],
  notes: [],
  connectors: [
    { id: 'c_one', from: { item: 'f_pic', element }, to: { item: 'f_live', element }, arrow: 'end', dash: false },
  ],
};
const line = board.connectors[0];
const published: PublishedEnd = {
  line: 'c_one',
  which: 'from',
  screen: 'f_pic',
  x: 40,
  y: 300,
  width: 120,
  height: 36,
};

describe('lineBoxes', () => {
  it("draws to a picture's element where publishing found it, and to a framed page's where it is now", () => {
    const rects = { f_live: { 'c_one:to': { rect: { x: 10, y: 20, width: 30, height: 40 }, moved: false } } };
    expect(lineBoxes(board, line, [published], rects)).toEqual({
      from: { x: 140, y: 350, width: 120, height: 36, angle: 0 },
      to: { x: 2010, y: 70, width: 30, height: 40, angle: 0 },
    });
  });

  it('has no box for an end nothing placed, or one published for another line', () => {
    expect(lineBoxes(board, line, [{ ...published, line: 'c_other' }], {})).toEqual({});
  });
});

describe('endsToFollow', () => {
  it('follows the ends on the page a framed screen shows now', () => {
    expect(endsToFollow(board, 'f_live', '/cards')).toEqual([
      { id: 'c_one:to', selector: 'main > button', text: 'Freeze', html: '<button>Freeze</button>' },
    ]);
    expect(endsToFollow(board, 'f_live', '/elsewhere')).toEqual([]);
    expect(endsToFollow(board, 'f_gone', '/cards')).toEqual([]);
  });
});
