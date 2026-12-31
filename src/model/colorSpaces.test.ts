import { describe, expect, it } from 'vitest';
import { labToRgb, lchToLab, linearToByte, oklabToRgb } from './colorSpaces.ts';

const near = (got: number[], want: number[], digits = 3) => {
  expect(got).toHaveLength(want.length);
  got.forEach((v, i) => {
    expect(v).toBeCloseTo(want[i], digits);
  });
};

describe('lchToLab', () => {
  it('turns chroma and a hue in radians into a and b', () => {
    near(lchToLab(0.2, 0), [0.2, 0]);
    near(lchToLab(0.2, Math.PI / 2), [0, 0.2]);
    near(lchToLab(0.2, Math.PI), [-0.2, 0]);
  });

  it('has no colour at no chroma, whatever the hue', () => {
    near(lchToLab(0, 1.234), [0, 0]);
  });
});

describe('oklabToRgb', () => {
  it('has white at full lightness and black at none', () => {
    near(oklabToRgb(1, 0, 0), [1, 1, 1]);
    near(oklabToRgb(0, 0, 0), [0, 0, 0]);
  });

  it('has sRGB red where the CSS Color 4 formulas put it, in linear light', () => {
    near(oklabToRgb(0.627955, 0.224863, 0.125846), [1, 0, 0], 2);
  });

  it('goes out of the 0–1 range for a colour sRGB cannot show', () => {
    const [r, g, b] = oklabToRgb(0.7, 0.3, 0);
    expect([r, g, b].some((c) => c < 0 || c > 1)).toBe(true);
  });
});

describe('labToRgb', () => {
  it('has D50 white at full lightness and black at none', () => {
    near(labToRgb(100, 0, 0), [1, 1, 1]);
    near(labToRgb(0, 0, 0), [0, 0, 0]);
  });

  it('has a grey in between, the same in every channel', () => {
    const [r, g, b] = labToRgb(50, 0, 0);
    expect(r).toBeCloseTo(g, 3);
    expect(g).toBeCloseTo(b, 3);
    expect(r).toBeGreaterThan(0.1);
    expect(r).toBeLessThan(0.3);
  });

  it('has sRGB red near where CSS Color 4 puts it', () => {
    near(labToRgb(54.29, 80.81, 69.89), [1, 0, 0], 1);
  });
});

describe('linearToByte', () => {
  it('has the ends at 0 and 255', () => {
    expect(linearToByte(0)).toBe(0);
    expect(linearToByte(1)).toBeCloseTo(255, 6);
  });

  it('clips what is out of the gamut', () => {
    expect(linearToByte(-0.2)).toBe(0);
    expect(linearToByte(1.7)).toBeCloseTo(255, 6);
  });

  it('encodes with the sRGB curve: a linear 0.5 is about 188, and the dark end is linear', () => {
    expect(linearToByte(0.5)).toBeCloseTo(188.0, 0);
    expect(linearToByte(0.002)).toBeCloseTo(255 * 12.92 * 0.002, 6);
  });
});
