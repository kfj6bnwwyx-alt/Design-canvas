import { describe, expect, it } from 'vitest';
import { isTriplet, tripletFn } from './tripletColors.ts';

describe('isTriplet', () => {
  it('takes three numbers apart by spaces or commas, with percents and degrees', () => {
    for (const v of ['222 47% 11%', '222.2 84% 4.9%', '34, 139, 34', '0.6 0.15 250', '210deg 40% 98%'])
      expect(isTriplet(v), v).toBe(true);
  });

  it('refuses what is not three numbers', () => {
    for (const v of ['222 47%', '1 2 3 4', '#fff', 'red', '4px 8px 4px', 'var(--a) 1 2', ''])
      expect(isTriplet(v), v).toBe(false);
  });
});

describe('tripletFn', () => {
  it('names the function a page writes, with or without the alpha form', () => {
    expect(tripletFn('hsl')).toBe('hsl');
    expect(tripletFn('HSLA')).toBe('hsl');
    expect(tripletFn('rgba')).toBe('rgb');
    expect(tripletFn('oklch')).toBe('oklch');
    expect(tripletFn('lab')).toBe('lab');
    expect(tripletFn('color')).toBeNull();
  });
});
