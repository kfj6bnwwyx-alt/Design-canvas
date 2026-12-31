import { describe, expect, it } from 'vitest';
import { parseColor, sameColor, withAlpha } from '../model/colors.ts';
import { colorSource, elementFormat, formatOf, withAlphaAs, writeColor, writtenColor } from './colorFormat.ts';
import { type Oklch, toOklch } from './oklch.ts';

const blue = toOklch('#1f6feb') as Oklch;

describe('writeColor', () => {
  it.each([
    ['oklch', undefined, 'oklch(0.5686 0.2023 259.67)'],
    ['oklch', 'oklch(70% 0.1 20)', 'oklch(56.86% 0.2023 259.67)'],
    ['hex', undefined, '#1f6feb'],
    ['rgb', undefined, 'rgb(31, 111, 235)'],
  ] as const)('as %s like %s', (format, like, want) => {
    expect(writeColor(blue, format, like)).toBe(want);
  });

  it('writes hsl with spaces, and with commas where the text it replaces had them', () => {
    const red = toOklch('#ff0000') as Oklch;
    expect(writeColor(red, 'hsl')).toBe('hsl(0 100% 50%)');
    expect(writeColor(red, 'hsl', 'hsl(222, 47%, 11%)')).toBe('hsl(0, 100%, 50%)');
    expect(writeColor({ ...red, a: 0.5 }, 'hsl', 'hsl(222, 47%, 11%)')).toBe('hsla(0, 100%, 50%, 0.5)');
    expect(writeColor({ ...red, a: 0.5 }, 'hsl')).toBe('hsl(0 100% 50% / 0.5)');
  });

  it('writes the alpha in each format', () => {
    const half = { ...blue, a: 0.5 };
    expect(writeColor(half, 'hex')).toBe('#1f6feb80');
    expect(writeColor(half, 'rgb')).toBe('rgba(31, 111, 235, 0.5)');
    expect(writeColor(half, 'oklch')).toBe('oklch(0.5686 0.2023 259.67 / 0.5)');
  });

  it('keeps a vivid colour in OKLCH and brings it in for every other format', () => {
    const vivid = { l: 0.8, c: 0.36, h: 145, a: 1 };
    expect(writeColor(vivid, 'oklch')).toBe('oklch(0.8 0.36 145)');
    expect(toOklch(writeColor(vivid, 'hex'))?.c).toBeCloseTo(0.252, 2);
  });

  it.each([
    '#000000',
    '#ffffff',
    '#808080',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    '#1f6feb',
    '#fb2c36',
    '#0f172a',
    '#f5f3ff',
    '#7b2cbf',
    '#336699',
  ])('brings %s back from every format within a step a channel', (hex) => {
    const want = parseColor(hex) as { r: number; g: number; b: number };
    for (const format of ['oklch', 'hex', 'rgb', 'hsl'] as const) {
      const text = writeColor(toOklch(hex) as Oklch, format);
      const back = parseColor(text) as { r: number; g: number; b: number };
      for (const c of ['r', 'g', 'b'] as const) {
        expect(Math.abs(back[c] - want[c]), `${text} ${c}`).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('a change of alpha alone', () => {
  it('keeps the format', () => {
    expect(withAlpha('oklch(0.72 0.11 75)', 0.5)).toBe('oklch(0.72 0.11 75 / 0.5)');
    expect(withAlpha('oklch(72% 0.11 75 / 0.5)', 1)).toBe('oklch(72% 0.11 75)');
    expect(withAlpha('#1f6feb', 0.5)).toBe('#1f6feb80');
    expect(withAlpha('#1f6feb80', 1)).toBe('#1f6feb');
    expect(withAlpha('#f00', 0.5)).toBe('#ff000080');
    expect(withAlpha('rgb(31, 111, 235)', 0.5)).toBe('rgba(31, 111, 235, 0.5)');
    expect(withAlpha('hsl(0 100% 50%)', 0.5)).toBe('hsl(0 100% 50% / 0.5)');
    expect(withAlpha('hsla(0, 100%, 50%, 0.2)', 1)).toBe('hsl(0, 100%, 50%)');
    expect(withAlpha('color(display-p3 0 1 0)', 0.5)).toBe('color(display-p3 0 1 0 / 0.5)');
    expect(sameColor(withAlpha('transparent', 0.5) as string, 'rgba(0, 0, 0, 0.5)')).toBe(true);
    expect(withAlpha('var(--x)', 0.5)).toBeNull();
  });

  it('reads a hex alpha as a browser reports it', () => {
    expect(parseColor('#1f6feb80')?.a).toBe(0.5);
  });
});

describe('a field’s alpha', () => {
  it('is written in the field’s format, a computed rgb() of a hex field as hex', () => {
    expect(withAlphaAs('rgb(31, 111, 235)', 0.5, 'hex')).toBe('#1f6feb80');
    expect(withAlphaAs('oklch(0.72 0.11 75)', 0.5, 'oklch', 'oklch(72% 0.11 75)')).toBe('oklch(0.72 0.11 75 / 0.5)');
    expect(withAlphaAs('rgb(31, 111, 235)', 0.5, 'rgb')).toBe('rgba(31, 111, 235, 0.5)');
    expect(withAlphaAs('var(--x)', 0.5, 'hex')).toBe('var(--x)');
  });
});

describe('the format a colour is written in', () => {
  it.each([
    ['oklch(0.1 0 0)', 'oklch'],
    ['oklab(0.1 0 0)', 'oklch'],
    ['lab(10 0 0)', 'oklch'],
    ['color(display-p3 1 0 0)', 'oklch'],
    ['#abc', 'hex'],
    ['rebeccapurple', 'hex'],
    ['rgba(1, 2, 3, 0.5)', 'rgb'],
    ['hsl(1 2% 3%)', 'hsl'],
    ['hwb(1 2% 3%)', 'hsl'],
  ] as const)('%s is %s', (value, want) => {
    expect(formatOf(value)).toBe(want);
  });

  it('is the token’s, else the written class’s, else the computed one’s, where a bare rgb() says nothing', () => {
    expect(elementFormat('rgb(1, 2, 3)')).toBe('hex');
    expect(elementFormat('rgb(1, 2, 3)', 'oklch(0.1 0 0)')).toBe('oklch');
    expect(elementFormat('rgb(1, 2, 3)', undefined, 'hsl(222 47% 11%)')).toBe('hsl');
    expect(elementFormat('rgb(1, 2, 3)', 'rgb(1 2 3)')).toBe('rgb');
    expect(elementFormat('oklch(0.5 0.1 20)')).toBe('oklch');
  });

  it('reads the colour an element’s own arbitrary class writes', () => {
    const classes = 'p-2 hover:bg-[#fff] bg-[hsl(222_47%_11%)] text-[14px] text-[#000]/50 border-[3px]';
    expect(writtenColor('background-color', classes)).toBe('hsl(222 47% 11%)');
    expect(writtenColor('color', classes)).toBe('#000');
    expect(writtenColor('border-color', classes)).toBeUndefined();
    expect(writtenColor('background-color', 'md:bg-[#fff] bg-red-500')).toBeUndefined();
    expect(writtenColor('width', classes)).toBeUndefined();
  });
});

describe('where a colour’s format is taken from', () => {
  it.each(['color-mix(in oklab, red 50%, blue)', '222 47% 11%', 'var(--color-red-500)', 'light-dark(red, blue)'])(
    'is not a token’s value that is no colour by itself: %s',
    (value) => {
      expect(colorSource(value)).toBeUndefined();
      expect(elementFormat('oklab(0.6 0.3 0.1)', colorSource(value))).toBe('oklch');
    },
  );

  it('is one that is a colour', () => {
    expect(colorSource('hsl(10 50% 50%)')).toBe('hsl(10 50% 50%)');
    expect(colorSource(undefined)).toBeUndefined();
  });
});
