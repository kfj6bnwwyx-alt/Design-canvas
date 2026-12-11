import { describe, expect, it } from 'vitest';
import type { Board, Connector } from './board.ts';
import { endBoxes, endKey, endRefsFor } from './lineEnds.ts';
import { DEFAULT_DEVICE } from './viewport.ts';

const element = { page: '/cards', selector: 'main > button', text: 'Freeze', html: '<button>Freeze</button>' };
const line: Connector = {
  id: 'c_one',
  from: { item: 'f_cards', element },
  to: { item: 'f_frozen' },
  arrow: 'end',
  dash: false,
};
const board: Board = {
  frames: [
    { id: 'f_cards', path: '/cards', device: DEFAULT_DEVICE.name, x: 1000, y: 200 },
    { id: 'f_frozen', path: '/cards/frozen', device: DEFAULT_DEVICE.name, x: 3000, y: 200 },
  ],
  notes: [],
  connectors: [line],
};
const rect = { x: 40, y: 300, width: 120, height: 36 };
const seen = (r: typeof rect | null) => ({ f_cards: { [endKey('c_one', 'from')]: r && { rect: r, moved: false } } });

describe('endRefsFor', () => {
  it('follows an end on an element of the page the screen shows', () => {
    expect(endRefsFor(board.connectors, board.frames[0])).toEqual([
      { id: 'c_one:from', selector: element.selector, text: element.text, html: element.html },
    ]);
  });

  it('follows nothing on a screen the end is not on, or showing another page', () => {
    expect(endRefsFor(board.connectors, board.frames[1])).toEqual([]);
    expect(endRefsFor(board.connectors, { ...board.frames[0], path: '/home' })).toEqual([]);
  });
});

describe('endBoxes', () => {
  it("puts an element's box on the board, from where its screen is", () => {
    expect(endBoxes(board, line, {}, seen(rect))).toEqual({
      from: { x: 1040, y: 500, width: 120, height: 36, angle: 0 },
    });
  });

  it('has no box for an element not found, or not yet reported', () => {
    expect(endBoxes(board, line, {}, seen(null))).toEqual({});
    expect(endBoxes(board, line, {}, {})).toEqual({});
  });

  it('keeps to the part of an element that is in its screen', () => {
    expect(endBoxes(board, line, {}, seen({ ...rect, y: -20 })).from).toEqual({
      x: 1040,
      y: 200,
      width: 120,
      height: 16,
      angle: 0,
    });
  });

  it('has no box for an element scrolled out of its screen', () => {
    expect(endBoxes(board, line, {}, seen({ ...rect, y: -36 }))).toEqual({});
    expect(endBoxes(board, line, {}, seen({ ...rect, y: DEFAULT_DEVICE.height }))).toEqual({});
  });

  it('has no box once the screen shows another page', () => {
    const moved = { ...board, frames: [{ ...board.frames[0], path: '/home' }, board.frames[1]] };
    expect(endBoxes(moved, line, {}, seen(rect))).toEqual({});
  });
});
