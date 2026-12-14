import { describe, expect, it } from 'vitest';
import { validPoint } from './pressPoint.ts';

describe('validPoint', () => {
  it('takes a point inside the window', () => {
    expect(validPoint(0, 0, 390, 800)).toBe(true);
    expect(validPoint(389.5, 799, 390, 800)).toBe(true);
  });

  it('refuses a point outside it', () => {
    expect(validPoint(-1, 10, 390, 800)).toBe(false);
    expect(validPoint(390, 10, 390, 800)).toBe(false);
    expect(validPoint(10, 800, 390, 800)).toBe(false);
  });

  it('refuses what is not a finite number', () => {
    expect(validPoint(Number.NaN, 1, 390, 800)).toBe(false);
    expect(validPoint(1, Number.POSITIVE_INFINITY, 390, 800)).toBe(false);
    expect(validPoint('1', 1, 390, 800)).toBe(false);
    expect(validPoint(undefined, null, 390, 800)).toBe(false);
  });
});
