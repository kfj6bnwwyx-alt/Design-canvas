import { describe, expect, it } from 'vitest';
import { fitted, inSrgb, type Oklch, toOklch } from './oklch.ts';

const rounded = (value: string) => {
  const { l, c, h, a } = toOklch(value) as Oklch;
  return [l.toFixed(4), c.toFixed(4), h.toFixed(2), a].map(Number);
};

describe('toOklch', () => {
  it.each([
    ['#1f6feb', [0.5686, 0.2023, 259.67, 1]],
    ['rgb(255 0 0 / 50%)', [0.628, 0.2577, 29.23, 0.5]],
    ['#808080', [0.5999, 0, 0, 1]],
    ['oklch(80% 0.36 145)', [0.8, 0.36, 145, 1]],
    ['oklch(0.5 0 none)', [0.5, 0, 0, 1]],
  ])('%s in OKLCH', (value, want) => {
    expect(rounded(value)).toEqual(want);
  });

  it('is null for what needs the page', () => {
    expect(toOklch('var(--brand)')).toBeNull();
    expect(toOklch('rebeccapurple')).toBeNull();
  });
});

describe('a standard screen', () => {
  it('knows what it can show', () => {
    expect(inSrgb(toOklch('#ff0000') as Oklch)).toBe(true);
    expect(inSrgb({ l: 0.72, c: 0.11, h: 75, a: 1 })).toBe(true);
    expect(inSrgb({ l: 0.8, c: 0.36, h: 145, a: 1 })).toBe(false);
  });

  it('brings a colour in by its chroma alone', () => {
    const vivid = { l: 0.8, c: 0.36, h: 145, a: 0.5 };
    const near = fitted(vivid);
    expect(near.c).toBeCloseTo(0.252, 2);
    expect(near).toMatchObject({ l: 0.8, h: 145, a: 0.5 });
    expect(inSrgb(near)).toBe(true);
    const plain = { l: 0.5, c: 0.05, h: 20, a: 1 };
    expect(fitted(plain)).toEqual(plain);
  });
});
