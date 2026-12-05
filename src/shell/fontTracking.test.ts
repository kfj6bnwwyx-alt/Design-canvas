import { describe, expect, it } from 'vitest';
import { letterSpacing, trackingAt } from './fontTracking.ts';

const table = { 11: { sizes: [3, 6, 11, 17, 28], em: [0.034, 0.034, 0, -0.031, 0.008] } };

describe('trackingAt', () => {
  it('reads between the sizes measured, and the nearest beyond them', () => {
    expect(trackingAt(table[11], 11)).toBe(0);
    expect(trackingAt(table[11], 8.5)).toBeCloseTo(0.017, 6);
    expect(trackingAt(table[11], 1)).toBe(0.034);
    expect(trackingAt(table[11], 200)).toBe(0.008);
    expect(trackingAt({ sizes: [], em: [] }, 5)).toBe(0);
  });
});

describe('letterSpacing', () => {
  it('spaces a name out zoomed in and tightens it zoomed out, as it was set at that size', () => {
    expect(letterSpacing(table, 11, 4)).toBe(0.034);
    expect(letterSpacing(table, 11, 11 / 17)).toBe(-0.03);
  });

  it('adds nothing at 100%, for a size not measured, or before anything is measured', () => {
    expect(letterSpacing(table, 11, 1)).toBeNull();
    expect(letterSpacing(table, 12, 4)).toBeNull();
    expect(letterSpacing(null, 11, 4)).toBeNull();
  });

  it('moves in steps, so a slow zoom changes it seldom', () => {
    expect(letterSpacing(table, 11, 1.05)).toBe(letterSpacing(table, 11, 1.06));
  });
});
