import { describe, expect, it } from 'vitest';
import { defaultBoard } from './board.ts';
import { resolveMerge } from './resolveMerge.ts';

const base = defaultBoard('http://localhost:3000');
const moved = (x: number) => ({ ...base, frames: [{ ...base.frames[0], x }] });
const noted = { ...base, notes: [{ id: 'n', x: 0, y: 0, runs: [] }] };

describe('resolveMerge', () => {
  it('merges changes that do not clash', () => {
    const r = resolveMerge(base, moved(5), noted);
    expect(r.kind).toBe('merged');
    if (r.kind === 'merged') expect([r.board.frames[0].x, r.board.notes.length]).toEqual([5, 1]);
  });

  it('asks, counting each thing once, when both changed a field differently', () => {
    expect(resolveMerge(base, moved(5), moved(9))).toEqual({ kind: 'ask', things: 1, canMerge: true });
  });

  it('merges a clash when this tab wins it', () => {
    const r = resolveMerge(base, moved(5), moved(9), true);
    expect(r.kind === 'merged' && r.board.frames[0].x).toBe(5);
  });

  it('merges a heading one tab added into a board another tab changed', () => {
    const headed = { ...base, headings: [{ id: 'h', x: 0, y: 0, text: 'Flow', size: 'm' as const }] };
    const r = resolveMerge(base, headed, moved(9));
    expect(r.kind === 'merged' && [r.board.headings?.length, r.board.frames[0].x]).toEqual([1, 9]);
  });

  it('asks with nothing to merge from when the starting board is not known', () => {
    expect(resolveMerge(null, moved(5), noted)).toEqual({ kind: 'ask', things: 0, canMerge: false });
  });

  it('asks when the merged board is past a limit', () => {
    const notes = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `n${from + i}`, x: 0, y: 0, runs: [] }));
    const r = resolveMerge(base, { ...base, notes: notes(0, 300) }, { ...base, notes: notes(1000, 300) });
    expect(r).toEqual({ kind: 'ask', things: 0, canMerge: false });
  });
});
