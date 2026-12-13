import { describe, expect, it } from 'vitest';
import { retryDelay } from './saveRetry.ts';

describe('retryDelay', () => {
  it('doubles from two seconds and stops at thirty', () => {
    expect([1, 2, 3, 4, 5, 6, 50].map(retryDelay)).toEqual([2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000]);
  });
});
