// The wrappers and colour() spaces beyond the first four (SPEC.md, "Tokens"): a triplet inside `lab()`, `lch()` or
// `hwb()`, and `color(display-p3 …)`.
import { describe, expect, it } from 'vitest';
import { parseColor, wellHex } from '../model/colors.ts';
import { tripletFn } from '../shared/tripletColors.ts';
import { type Oklch, toOklch } from './oklch.ts';
import { tripletColor, writeTriplet } from './tripletColors.ts';

const color = (value: string): Oklch => toOklch(value) as Oklch;

describe.each([
  ['lab', '54.29 80.8 69.89', '54.29% 80.8 69.89'],
  ['lch', '54.29 106.84 40.86', '54.29% 106.84 40.86'],
  ['hwb', '0 0% 0%', '0deg 0% 0%'],
] as const)('a triplet wrapped in %s()', (fn, red, other) => {
  it('is read as that function', () => {
    expect(tripletFn(fn)).toBe(fn);
  });

  it('paints as the colour it makes', () => {
    for (const value of [red, other]) expect(wellHex(tripletColor(fn, value) ?? '')).toMatch(/^#f[ef]0[01]0[01]$/);
  });

  it('is written back as three numbers that make the picked colour', () => {
    for (const hex of ['#3366cc', '#808080', '#10b981']) {
      const written = writeTriplet(fn, color(hex), red);
      expect(written.split(' ')).toHaveLength(3);
      const back = parseColor(tripletColor(fn, written) as string);
      const wanted = parseColor(hex) as { r: number; g: number; b: number };
      for (const c of ['r', 'g', 'b'] as const) expect(Math.abs((back?.[c] ?? -99) - wanted[c])).toBeLessThan(1.5);
    }
  });

  it('keeps a percent on the lightness where the token had one, and is not read with commas', () => {
    expect(tripletColor(fn, red.replaceAll(' ', ', '))).toBeNull();
    if (fn !== 'hwb') expect(writeTriplet(fn, color('#808080'), other)).toMatch(/^[\d.]+% /);
  });
});

describe('color()', () => {
  it('reads display-p3 and linear sRGB, clipped to what a well can show', () => {
    expect(wellHex('color(display-p3 1 1 1)')).toBe('#ffffff');
    expect(wellHex('color(display-p3 1 0 0)')).toBe('#ff0000');
    expect(wellHex('color(display-p3 0.5 0.5 0.5)')).toBe('#808080');
    expect(wellHex('color(srgb-linear 0.2158605 0.2158605 0.2158605)')).toBe('#808080');
    expect(parseColor('color(display-p3 0 0 0 / 0.5)')?.a).toBe(0.5);
    expect(parseColor('color(made-up 0 0 0)')).toBeNull();
  });
});
