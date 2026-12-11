import { describe, expect, it } from 'vitest';
import type { ScreenSource } from '../../src/shared/published.ts';
import type { Board } from '../../src/shell/board.ts';
import { endsToFind, publishedEnds } from './lineEnds.ts';

const element = { page: '/cards', selector: 'main > button', text: 'Freeze', html: '<button>Freeze</button>' };
const board: Board = {
  frames: [
    { id: 'f_cards', path: '/cards', device: 'Laptop', x: 0, y: 0 },
    { id: 'f_live', path: '/cards', device: 'Laptop', x: 2000, y: 0 },
  ],
  notes: [{ id: 'n_one', x: 0, y: 0, runs: [] }],
  connectors: [
    { id: 'c_one', from: { item: 'f_cards', element }, to: { item: 'n_one' }, arrow: 'end', dash: false },
    { id: 'c_two', from: { item: 'n_one' }, to: { item: 'f_live', element }, arrow: 'end', dash: false },
  ],
};
const image = { kind: 'image' } as ScreenSource;
const live = { kind: 'live' } as ScreenSource;
const rect = { x: 40, y: 300, width: 120.04, height: 36 };

describe('endsToFind', () => {
  it("asks for the elements lines end on in that screen's page", () => {
    expect(endsToFind(board, board.frames[0])).toEqual([{ thread: 'c_one:from', selector: 'main > button' }]);
    expect(endsToFind(board, board.frames[1])).toEqual([{ thread: 'c_two:to', selector: 'main > button' }]);
    expect(endsToFind(board, { ...board.frames[0], path: '/home' })).toEqual([]);
  });
});

describe('publishedEnds', () => {
  const sources = { f_cards: image, f_live: live };

  it('places an end found in a picture', () => {
    expect(publishedEnds(board, sources, { f_cards: { 'c_one:from': rect } })).toEqual([
      { line: 'c_one', which: 'from', screen: 'f_cards', x: 40, y: 300, width: 120, height: 36 },
    ]);
  });

  it('places none for an element not found, off the picture, or on a screen that is not a picture', () => {
    expect(publishedEnds(board, sources, { f_cards: { 'c_one:from': null } })).toEqual([]);
    expect(publishedEnds(board, sources, { f_cards: { 'c_one:from': { ...rect, y: 5000 } } })).toEqual([]);
    expect(publishedEnds(board, sources, { f_live: { 'c_two:to': rect } })).toEqual([]);
  });
});
