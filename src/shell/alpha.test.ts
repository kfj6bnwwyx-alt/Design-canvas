import { describe, expect, it } from 'vitest';
import { stepAlpha, typedAlpha } from './alpha.ts';

describe('typedAlpha', () => {
  it('reads a percent, with or without its sign, kept from 0 to 100', () => {
    expect(typedAlpha('50')).toBe(50);
    expect(typedAlpha(' 50 % ')).toBe(50);
    expect(typedAlpha('62.5')).toBe(63);
    expect(typedAlpha('250')).toBe(100);
    expect(typedAlpha('0')).toBe(0);
  });

  it('ignores what is not a percent', () => {
    for (const text of ['', 'half', '-5', '5px', '1e2', '50 50']) expect(typedAlpha(text)).toBeNull();
  });
});

describe('stepAlpha', () => {
  it('moves by one, or ten with Shift, and stops at the ends', () => {
    expect(stepAlpha(50, 1, false)).toBe(51);
    expect(stepAlpha(50, -1, true)).toBe(40);
    expect(stepAlpha(95, 1, true)).toBe(100);
    expect(stepAlpha(3, -1, true)).toBe(0);
  });
});
