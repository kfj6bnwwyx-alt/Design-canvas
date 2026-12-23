import { describe, expect, it } from 'vitest';
import { type FlexItem, shrunkSize } from './flexShrink.ts';

// The arithmetic; what is read from a page is compared with Chrome in e2e/importantPercent.spec.ts.

const item = (base: number, over: Partial<FlexItem> = {}): FlexItem => ({
  base,
  edges: 0,
  margin: 0,
  shrink: 1,
  min: 0,
  max: Number.POSITIVE_INFINITY,
  holds: 0,
  ...over,
});

const line = (items: FlexItem[], room = 600, gaps = 0) => ({ room, gaps, items });

describe('shrunkSize', () => {
  it('takes from each by its shrink factor times its size', () => {
    expect(shrunkSize(line([item(360), item(500)]), 0)).toBeCloseTo(360 - (260 * 360) / 860, 6);
    expect(shrunkSize(line([item(400, { shrink: 0 }), item(400)]), 1)).toBe(200);
  });

  it('counts gaps and margins', () => {
    expect(shrunkSize(line([item(300, { margin: 10 }), item(300)], 600, 20), 0)).toBeCloseTo(285, 6);
  });

  it('stops at a minimum and gives the rest to the others', () => {
    expect(shrunkSize(line([item(400), item(400, { min: 350 })]), 0)).toBe(250);
  });

  it('takes only the fraction the factors add to when under 1', () => {
    expect(shrunkSize(line([item(500, { shrink: 0.25 }), item(300, { shrink: 0 })]), 0)).toBe(450);
  });

  it('is nothing for a line that fits', () => {
    expect(shrunkSize(line([item(300), item(300)]), 0)).toBeNull();
  });

  it('is nothing when an item would end under what its content may hold it at', () => {
    expect(shrunkSize(line([item(360, { holds: 300 }), item(500)]), 0)).toBeNull();
    expect(shrunkSize(line([item(360, { holds: 20 }), item(500)]), 0)).toBeCloseTo(251.16, 1);
  });
});
