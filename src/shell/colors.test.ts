import { describe, expect, it } from 'vitest';
import { compactRgb, hexToRgb, isTransparent, parseColor, sameColor, wellHex } from './colors.ts';

describe('colours', () => {
  it('shows any colour it can read in the well, which has no alpha', () => {
    expect(wellHex('rgb(31, 111, 235)')).toBe('#1f6feb');
    expect(wellHex('rgba(1, 2, 3, 0.5)')).toBe('#010203');
    // Tailwind 4's red-500.
    expect(wellHex('oklch(0.637 0.237 25.331)')).toBe('#fb2c36');
    expect(wellHex('red')).toBeNull();
  });

  it('writes a computed colour whole: hex when opaque, alpha kept when not', () => {
    expect(compactRgb('rgb(31, 111, 235)')).toBe('#1f6feb');
    expect(compactRgb('rgba(1, 2, 3, 1)')).toBe('#010203');
    expect(compactRgb('rgba(0, 0, 0, 0.5)')).toBe('rgba(0,0,0,0.5)');
    expect(compactRgb('oklch(0.5 0.1 200)')).toBeNull();
    expect(compactRgb('#ff0000')).toBeNull();
  });

  it('writes hex the way a browser reports it, so verification can compare', () => {
    expect(hexToRgb('#1f6feb')).toBe('rgb(31, 111, 235)');
  });

  it('knows an unset background', () => {
    expect(isTransparent('rgba(0, 0, 0, 0)')).toBe(true);
    expect(isTransparent('transparent')).toBe(true);
    expect(isTransparent('rgba(0, 0, 0, 0.5)')).toBe(false);
    expect(isTransparent('rgb(0, 0, 0)')).toBe(false);
  });
});

describe('parseColor', () => {
  const rounded = (value: string) => {
    const c = parseColor(value);
    return c && [Math.round(c.r), Math.round(c.g), Math.round(c.b), c.a];
  };

  it('reads hex in every length', () => {
    expect(rounded('#f00')).toEqual([255, 0, 0, 1]);
    expect(rounded('#ff0000')).toEqual([255, 0, 0, 1]);
    expect(rounded('#FF000000')).toEqual([255, 0, 0, 0]);
  });

  it('reads both rgb() syntaxes, and percentages', () => {
    expect(rounded('rgb(1, 2, 3)')).toEqual([1, 2, 3, 1]);
    expect(rounded('rgb(1 2 3 / 50%)')).toEqual([1, 2, 3, 0.5]);
    expect(rounded('rgb(100% 0% 0%)')).toEqual([255, 0, 0, 1]);
  });

  it('reads what browsers report for modern colours', () => {
    expect(rounded('oklch(62.8% 0.2577 29.23)')).toEqual([255, 0, 0, 1]);
    expect(rounded('oklab(0.628 0.2249 0.1258)')).toEqual([255, 0, 0, 1]);
    expect(rounded('lab(54.29 80.81 69.89)')).toEqual([255, 0, 0, 1]);
    expect(rounded('lch(54.29 106.84 40.85)')).toEqual([255, 0, 0, 1]);
    expect(rounded('color(srgb 1 0 0 / 0.5)')).toEqual([255, 0, 0, 0.5]);
    expect(rounded('oklch(0 none none)')).toEqual([0, 0, 0, 1]);
  });

  it("doesn't guess at what needs the page", () => {
    expect(parseColor('red')).toBeNull();
    expect(parseColor('currentcolor')).toBeNull();
    expect(parseColor('var(--brand)')).toBeNull();
    expect(parseColor('color(display-p3 1 0 0)')).toBeNull();
  });
});

describe('sameColor', () => {
  it('compares across colour spaces', () => {
    expect(sameColor('#fb2c36', 'oklch(0.637 0.237 25.331)')).toBe(true);
    expect(sameColor('rgb(255, 0, 0)', 'oklch(0.637 0.237 25.331)')).toBe(false);
    expect(sameColor('#ff0000', 'rgb(255, 0, 0)')).toBe(true);
  });

  it('counts alpha, except that invisible is invisible', () => {
    expect(sameColor('rgba(0, 0, 0, 0.5)', 'rgb(0, 0, 0)')).toBe(false);
    expect(sameColor('rgba(0, 0, 0, 0.5)', '#00000080')).toBe(true);
    expect(sameColor('transparent', 'rgba(255, 255, 255, 0)')).toBe(true);
  });

  it("says when it can't tell", () => {
    expect(sameColor('red', 'rgb(255, 0, 0)')).toBeNull();
  });
});
