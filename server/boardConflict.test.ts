import { describe, expect, it } from 'vitest';
import { boardConflict } from './boardConflict.ts';

describe('a save that would overwrite a newer board', () => {
  const saved = { savedAt: 7, notes: ['kept'] };

  it('is a conflict when it was built on another save, or on none', () => {
    expect(boardConflict(saved, { base: 6 })).toBe(7);
    expect(boardConflict(saved, { base: null })).toBe(7);
  });

  it('is not one when it was built on the board on disk', () => {
    expect(boardConflict(saved, { base: 7 })).toBeNull();
  });

  it('is not one when nothing is saved, the saved board has no stamp, or the sender keeps no stamps', () => {
    expect(boardConflict(null, { base: 3 })).toBeNull();
    expect(boardConflict({}, { base: 3 })).toBeNull();
    expect(boardConflict(saved, {})).toBeNull();
  });

  it('is not one when the board sent is the board on disk, whatever it was built on', () => {
    const board = { frames: [{ id: 'a' }], notes: [], savedAt: 7 };
    expect(boardConflict(board, { base: 3, notes: [], frames: [{ id: 'a' }] })).toBeNull();
    expect(boardConflict(board, { base: 3, notes: [], frames: [{ id: 'b' }] })).toBe(7);
  });

  it('is not one when the two differ only in which page saved them', () => {
    const board = { frames: [{ id: 'a' }], savedBy: 'tab-a', savedAt: 7 };
    expect(boardConflict(board, { base: 3, frames: [{ id: 'a' }], savedBy: 'tab-b' })).toBeNull();
    expect(boardConflict(board, { base: 3, frames: [{ id: 'b' }], savedBy: 'tab-b' })).toBe(7);
  });
});
