import { describe, expect, it } from 'vitest';
import { defaultBoard } from './board.ts';
import { startHistory } from './history.ts';
import { changedStamp, outsideAction, startedAt } from './outsideBoard.ts';

const board = defaultBoard('http://localhost:3000');

describe('outsideAction', () => {
  it('takes a newer board when nothing here is unsaved, and asks when something is', () => {
    expect(outsideAction({ board, savedAt: 2, base: 1, unsaved: false })).toBe('adopt');
    expect(outsideAction({ board, savedAt: 2, base: 1, unsaved: true })).toBe('ask');
  });

  it('leaves a board it already knows, or cannot read, alone', () => {
    expect(outsideAction({ board, savedAt: 2, base: 2, unsaved: true })).toBe('ignore');
    expect(outsideAction({ board: null, savedAt: 2, base: 1, unsaved: false })).toBe('ignore');
    expect(outsideAction({ board, savedAt: null, base: 1, unsaved: false })).toBe('ignore');
  });
});

describe('changedStamp', () => {
  it('reads a stamp from an event', () => {
    expect(changedStamp({ savedAt: 5 })).toBe(5);
    expect(changedStamp({ savedAt: '5' })).toBeNull();
    expect(changedStamp(null)).toBeNull();
  });
});

describe('startedAt', () => {
  it('drops every step and puts the board in the present', () => {
    const old = { ...board, frames: [] };
    const h = { past: [{ board: old, n: 1 }], present: { board: old, n: 2 }, future: [{ board: old, n: 3 }] };
    expect(startedAt<{ board: typeof board; n: number }>(board)(h)).toEqual({
      past: [],
      present: { board, n: 2 },
      future: [],
    });
    expect(startedAt(board)(startHistory({ board: old }))).toEqual({ past: [], present: { board }, future: [] });
  });
});
