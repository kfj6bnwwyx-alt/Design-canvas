import { describe, expect, it } from 'vitest';
import { isId } from './ids.ts';

describe('isId', () => {
  it('accepts a word of letters, digits, underscores and hyphens', () => {
    expect(isId('frame_1')).toBe(true);
    expect(isId('a-b_C9')).toBe(true);
  });

  it('refuses an empty one, one with a separator, and one that is too long', () => {
    expect(isId('')).toBe(false);
    expect(isId('a b')).toBe(false);
    expect(isId('../x')).toBe(false);
    expect(isId('a\n')).toBe(false);
    expect(isId('x'.repeat(65))).toBe(false);
    expect(isId('x'.repeat(64))).toBe(true);
  });

  it('refuses what is not a string', () => {
    expect(isId(1)).toBe(false);
    expect(isId(null)).toBe(false);
    expect(isId(undefined)).toBe(false);
  });
});
