import { describe, expect, it } from 'vitest';
import { imageAllowances, MOST_PICTURES } from './imageShares.ts';

describe('imageAllowances', () => {
  it('gives each its need when all fit', () => {
    expect(imageAllowances([10_000, 20_000], 100_000, 50_000)).toEqual([10_000, 20_000]);
  });

  it('shares evenly among pictures that all need more than their share', () => {
    const a = imageAllowances(new Array(22).fill(400_000), 1_500_000, 400_000);
    expect(a).toHaveLength(22);
    for (const x of a) expect(x).toBeGreaterThanOrEqual(Math.floor(1_500_000 / 22));
    expect(a.reduce((sum, x) => sum + x, 0)).toBeLessThanOrEqual(1_500_000);
  });

  it('lets small ones give back what they do not need', () => {
    const a = imageAllowances([5000, 400_000, 400_000], 100_000, 400_000);
    expect(a[0]).toBe(5000);
    expect(a[1]).toBe(47_500);
    expect(a[2]).toBe(47_500);
  });

  it('never gives one more than each, nor all more than the total', () => {
    const a = imageAllowances([900_000, 900_000], 5_000_000, 400_000);
    expect(a).toEqual([400_000, 400_000]);
    const b = imageAllowances(new Array(10).fill(90_000), 300_000, 90_000);
    expect(b.reduce((s, x) => s + x, 0)).toBeLessThanOrEqual(300_000);
  });

  it('leaves out the last pictures when a share would be too thin to be worth it', () => {
    const a = imageAllowances(new Array(10).fill(100_000), 20_000, 100_000, 5000);
    expect(a.filter((x) => x > 0)).toHaveLength(4);
    expect(a.slice(0, 4).every((x) => x === 5000)).toBe(true);
    expect(a.slice(4)).toEqual(new Array(6).fill(0));
  });

  it('keeps tiny pictures whatever their number, their need being small', () => {
    const a = imageAllowances(new Array(100).fill(500), 1_500_000, 400_000);
    expect(a.every((x) => x === 500)).toBe(true);
  });

  it('shares only so many pictures', () => {
    const a = imageAllowances(new Array(MOST_PICTURES + 5).fill(100), 1_500_000, 400_000);
    expect(a.slice(MOST_PICTURES)).toEqual(new Array(5).fill(0));
    expect(a[0]).toBe(100);
  });

  it('gives nothing for nothing', () => {
    expect(imageAllowances([], 1000, 100)).toEqual([]);
  });
});
