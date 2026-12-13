import { describe, expect, it } from 'vitest';
import { latestOnly } from './latestOnly.ts';

describe('latestOnly', () => {
  it('holds the latest ask current and every earlier one stale', () => {
    const begin = latestOnly();
    const first = begin();
    expect(first()).toBe(true);
    const second = begin();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });
});
