import { describe, expect, it } from 'vitest';
import { alphaPercent, compactRgb, isTransparent, parseColor, sameColor, wellHex, withAlpha } from './colors.ts';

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
    expect(parseColor('color(rec2020 1 0 0)')).toBeNull();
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

  it('tells two vivid colours apart, though a standard screen clips them to one', () => {
    expect(sameColor('oklch(0.50 0.2 120)', 'oklch(0.50 0.24 120)')).toBe(false);
    expect(sameColor('oklch(0.50 0.24 120)', 'oklch(50% 0.24 120)')).toBe(true);
    expect(sameColor('color(display-p3 0 1 0)', 'oklch(0.8664 0.2948 142.5)')).toBe(false);
  });

  it('still takes a vivid palette colour for the hex a page or a build tool gives for it', () => {
    expect(sameColor('oklch(0.637 0.237 25.331)', '#fb2c36')).toBe(true);
  });

  it("says when it can't tell", () => {
    expect(sameColor('red', 'rgb(255, 0, 0)')).toBeNull();
  });
});

describe('alpha', () => {
  it('sets the alpha of any colour it can read, in the format it has', () => {
    expect(withAlpha('rgb(31, 111, 235)', 0.5)).toBe('rgba(31, 111, 235, 0.5)');
    expect(withAlpha('rgba(31, 111, 235, 0.2)', 1)).toBe('rgb(31, 111, 235)');
    expect(withAlpha('#1f6feb', 0.333)).toBe('#1f6feb55');
    expect(withAlpha('oklch(0.637 0.237 25.331)', 0.5)).toBe('oklch(0.637 0.237 25.331 / 0.5)');
    expect(withAlpha('red', 0.5)).toBeNull();
  });

  it('reads alpha as a whole percent', () => {
    expect(alphaPercent('rgba(0, 0, 0, 0.5)')).toBe(50);
    expect(alphaPercent('rgb(0, 0, 0)')).toBe(100);
    expect(alphaPercent('rgba(0, 0, 0, 0.375)')).toBe(38);
    expect(alphaPercent('red')).toBe(100);
  });
});

describe('a colour function not read whole', () => {
  it.each([
    'rgb(a b c)',
    'oklch(banana 1 2)',
    'rgb()',
    'oklch(0.5)',
    'oklch(from red l c h)',
    'rgb(from #fff r g b)',
    'hsl(10deg2 50% 50%)',
    'rgb(1 2 3 nothing)',
  ])('is null, so that the browser’s colour is used: %s', (value) => {
    expect(parseColor(value)).toBeNull();
  });

  it.each([
    ['hsl(0.5turn 50% 50%)', 'hsl(180 50% 50%)'],
    ['hsl(3.141592653589793rad 50% 50%)', 'hsl(180 50% 50%)'],
    ['hsl(200grad 50% 50%)', 'hsl(180 50% 50%)'],
    ['hsl(180deg 50% 50%)', 'hsl(180 50% 50%)'],
    ['oklch(0.6 0.1 0.5turn)', 'oklch(0.6 0.1 180)'],
    ['hwb(0.5turn 10% 10%)', 'hwb(180 10% 10%)'],
  ])('reads an angle’s unit: %s', (value, same) => {
    expect(parseColor(value)).toEqual(parseColor(same));
  });
});
