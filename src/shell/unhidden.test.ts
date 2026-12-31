import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { unhiddenIds } from './unhidden.ts';

const note = (id: string, hidden = false) => ({ id, x: 0, y: 0, runs: [], ...(hidden && { hiddenFromAI: true }) });
const doc = (id: string, hidden = false) => ({
  id,
  x: 0,
  y: 0,
  slug: id,
  width: 400,
  ...(hidden && { hiddenFromAI: true }),
});
const board = (docs: ReturnType<typeof doc>[], notes: ReturnType<typeof note>[]) =>
  ({ frames: [], notes, docs, connectors: [] }) as unknown as Board;

describe('the cards and notes a tab un-hid', () => {
  const base = board([doc('d1', true), doc('d2')], [note('n1', true), note('n2')]);

  it('names what the board it built on had hidden and it now shows', () => {
    expect(unhiddenIds(base, board([doc('d1'), doc('d2')], [note('n1', true), note('n2')]))).toEqual(['d1']);
  });

  it('names nothing for what the tab never saw hidden, nor for what it took off or left hidden', () => {
    const open = board([doc('d1', true), doc('d2')], [note('n2')]);
    expect(unhiddenIds(base, open)).toEqual([]);
    expect(unhiddenIds(board([], []), board([doc('d1')], []))).toEqual([]);
  });

  it('names nothing without a board it built on', () => {
    expect(unhiddenIds(null, board([doc('d1')], []))).toEqual([]);
  });
});
