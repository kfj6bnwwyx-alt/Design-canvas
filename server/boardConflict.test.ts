import { describe, expect, it } from 'vitest';
import { boardConflict } from './boardConflict.ts';

describe('a save that would overwrite a newer board', () => {
  const saved = { savedAt: 7 };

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
});
