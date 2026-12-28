import { describe, expect, it } from 'vitest';
import { isTreeAnswer, MAX_TREE_NAME, MAX_TREE_ROWS, type TreeRow } from './elementTree.ts';

const row: TreeRow = { id: 'a-1', depth: 0, kind: 'box', name: 'main', open: false };
const answer = (over: object = {}) => ({ rows: [{ ...row, ...over }], omitted: 0 });

describe('isTreeAnswer', () => {
  it('takes an answer within the limits', () => {
    expect(isTreeAnswer({ rows: [], omitted: 0 })).toBe(true);
    expect(isTreeAnswer(answer())).toBe(true);
    expect(isTreeAnswer(answer({ depth: 3, tag: 'div.card', open: null, hidden: true, more: 12, kind: 'frame' }))).toBe(
      true,
    );
    expect(isTreeAnswer(answer({ name: 'x'.repeat(MAX_TREE_NAME) }))).toBe(true);
    const many = Array.from({ length: MAX_TREE_ROWS }, (_, i) => ({ ...row, id: `a-${i}` }));
    expect(isTreeAnswer({ rows: many, omitted: 40 })).toBe(true);
  });

  it("refuses too many rows, a name that is too long, a depth that isn't a whole number from 0, and an unknown kind", () => {
    expect(isTreeAnswer({ rows: Array(MAX_TREE_ROWS + 1).fill(row), omitted: 0 })).toBe(false);
    expect(isTreeAnswer(answer({ name: 'x'.repeat(MAX_TREE_NAME + 1) }))).toBe(false);
    expect(isTreeAnswer(answer({ tag: 'x'.repeat(MAX_TREE_NAME + 1) }))).toBe(false);
    for (const depth of [-1, 1.5, '0', Number.NaN, MAX_TREE_ROWS]) expect(isTreeAnswer(answer({ depth }))).toBe(false);
    expect(isTreeAnswer(answer({ kind: 'script' }))).toBe(false);
  });

  it('refuses an answer that gives two rows one id', () => {
    expect(isTreeAnswer({ rows: [row, { ...row, name: 'other' }], omitted: 0 })).toBe(false);
  });

  it('takes `stopped` only as true or absent', () => {
    expect(isTreeAnswer({ rows: [], omitted: 0, stopped: true })).toBe(true);
    for (const stopped of [false, 1, 'true', null]) {
      expect(isTreeAnswer({ rows: [], omitted: 0, stopped }), String(stopped)).toBe(false);
    }
  });

  it('refuses what is not an answer, or a row with a field of the wrong kind', () => {
    for (const bad of [null, [], {}, { rows: {}, omitted: 0 }, { rows: [null], omitted: 0 }, { rows: [] }]) {
      expect(isTreeAnswer(bad), JSON.stringify(bad)).toBe(false);
    }
    expect(isTreeAnswer({ rows: [], omitted: -1 })).toBe(false);
    for (const over of [{ id: 1 }, { id: 'x'.repeat(101) }, { open: 'yes' }, { hidden: false }, { more: 0.5 }]) {
      expect(isTreeAnswer(answer(over)), JSON.stringify(over)).toBe(false);
    }
  });
});
