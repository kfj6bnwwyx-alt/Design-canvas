import { describe, expect, it } from 'vitest';
import { defaultBoard } from '../model/board.ts';
import { startHistory } from '../model/history.ts';
import { changedBy, changedStamp, outsideAction, startedAt } from './outsideBoard.ts';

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

describe("outsideAction on this tab's own save", () => {
  it('leaves a board this tab saved alone, though its answer has not arrived to move the base', () => {
    const facts = { board, savedAt: 2, base: 1, unsaved: true };
    expect(outsideAction({ ...facts, savedBy: 'p_me', me: 'p_me' })).toBe('ignore');
    expect(outsideAction({ ...facts, savedBy: 'p_other', me: 'p_me' })).toBe('ask');
    expect(outsideAction({ ...facts, savedBy: null, me: 'p_me' })).toBe('ask');
  });
});

describe('changedStamp', () => {
  it('reads a stamp from an event', () => {
    expect(changedStamp({ savedAt: 5 })).toBe(5);
    expect(changedStamp({ savedAt: '5' })).toBeNull();
    expect(changedStamp(null)).toBeNull();
  });
});

describe('changedBy', () => {
  it('reads the saving tab from an announcement, and nothing from an outside change', () => {
    expect(changedBy({ savedAt: 5, savedBy: 'p_1' })).toBe('p_1');
    expect(changedBy({ savedAt: 5 })).toBeNull();
    expect(changedBy({ savedBy: 7 })).toBeNull();
    expect(changedBy(null)).toBeNull();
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
