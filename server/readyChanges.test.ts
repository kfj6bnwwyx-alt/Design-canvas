import { describe, expect, it } from 'vitest';
import { readyChanges } from './readyChanges.ts';

const frame = (id: string, extra: object = {}) => ({ id, path: `/${id}`, device: 'Desktop', x: 0, y: 0, ...extra });

describe('readyChanges', () => {
  it('tells a screen marked ready, and one taken off ready', () => {
    const before = { frames: [frame('a'), frame('b', { ready: true, name: 'Checkout' })] };
    const after = { frames: [frame('a', { ready: true, name: 'Home' }), frame('b')] };
    expect(readyChanges(before, after)).toEqual([
      { id: 'a', name: 'Home', page: '/a', ready: true },
      { id: 'b', name: '/b', page: '/b', ready: false },
    ]);
  });

  it('is nothing when no flag moved', () => {
    const board = { frames: [frame('a', { ready: true }), frame('b')] };
    expect(readyChanges(board, board)).toEqual([]);
  });

  it('counts a new screen that is ready, not one taken off the board', () => {
    expect(readyChanges({ frames: [frame('a', { ready: true })] }, { frames: [frame('b', { ready: true })] })).toEqual([
      { id: 'b', name: '/b', page: '/b', ready: true },
    ]);
    expect(readyChanges(null, { frames: [frame('a', { ready: true })] })).toEqual([
      { id: 'a', name: '/a', page: '/a', ready: true },
    ]);
    expect(readyChanges(null, { frames: [frame('a')] })).toEqual([]);
  });

  it('reads anything as untrusted', () => {
    expect(readyChanges('x', { frames: [null, 4, { id: 1 }, frame('a', { ready: 'yes', name: 7 })] })).toEqual([]);
    expect(readyChanges({}, {})).toEqual([]);
  });
});
