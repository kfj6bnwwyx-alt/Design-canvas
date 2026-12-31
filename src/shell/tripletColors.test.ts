import { describe, expect, it } from 'vitest';
import { parseColor } from '../model/colors.ts';
import { type Oklch, toOklch } from './oklch.ts';
import { tripletColor, writeTriplet } from './tripletColors.ts';

const color = (value: string): Oklch => toOklch(value) as Oklch;

describe('tripletColor', () => {
  it('gives the colour a triplet makes in its function', () => {
    expect(parseColor(tripletColor('hsl', '0 100% 50%') ?? '')).toMatchObject({ r: 255, g: 0, b: 0 });
    expect(parseColor(tripletColor('rgb', '34, 139, 34') ?? '')).toMatchObject({ r: 34, g: 139, b: 34 });
    expect(tripletColor('oklch', '0.6 0.15 250')).toBe('oklch(0.6 0.15 250)');
  });

  it('is null for what is no triplet', () => {
    expect(tripletColor('hsl', 'red')).toBeNull();
  });
});

describe('writeTriplet', () => {
  it('writes a colour as three numbers in the form the token had, and reads back as the same colour', () => {
    for (const fn of ['hsl', 'rgb', 'oklch', 'oklab'] as const) {
      for (const hex of ['#1f6feb', '#d12f2f', '#0a0a0a', '#ffffff', '#336699']) {
        const text = writeTriplet(fn, color(hex), '0 0 0');
        const back = parseColor(tripletColor(fn, text) ?? '');
        const want = parseColor(hex);
        expect(back, `${fn} ${hex} ${text}`).not.toBeNull();
        for (const k of ['r', 'g', 'b'] as const) {
          expect(Math.abs((back?.[k] ?? 0) - (want?.[k] ?? 0)), `${fn} ${hex} ${k}`).toBeLessThan(2.5);
        }
      }
    }
  });

  it('does not clip an oklch triplet, and brings an hsl one in', () => {
    expect(writeTriplet('oklch', color('oklch(0.8 0.36 145)'), '0 0 0')).toBe('0.8 0.36 145');
    const hsl = writeTriplet('hsl', color('oklch(0.8 0.36 145)'), '0 0 0');
    expect(color(tripletColor('hsl', hsl) as string).c).toBeCloseTo(0.252, 2);
  });

  it('writes an hsl triplet the way shadcn does, and keeps commas when the token used them', () => {
    expect(writeTriplet('hsl', color('#0f172a'), '222 47% 11%')).toBe('222.2 47.4% 11.2%');
    expect(writeTriplet('rgb', color('#228b22'), '34, 139, 34')).toBe('34, 139, 34');
    expect(writeTriplet('rgb', color('#228b22'), '34 139 34')).toBe('34 139 34');
  });
});
