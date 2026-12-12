import { describe, expect, it } from 'vitest';
import { fontSizeByHand, lineHeightByHand } from './byHand.ts';

describe('lineHeightByHand', () => {
  it('is a number or percent of the font size', () => {
    expect(lineHeightByHand('1.5', 16)).toBe('24px');
    expect(lineHeightByHand('150%', 16)).toBe('24px');
    expect(lineHeightByHand('1.333', 15)).toBe('19.995px');
    expect(lineHeightByHand('.5', 10)).toBe('5px');
  });

  it('is nothing for what is not one of those, or with no font size', () => {
    for (const value of ['normal', '24px', '1.5em', 'calc(1 * 2)', '']) expect(lineHeightByHand(value, 16)).toBeNull();
    expect(lineHeightByHand('1.5', Number.NaN)).toBeNull();
  });
});

describe('fontSizeByHand', () => {
  it('is a percent or em of the parent’s font size', () => {
    expect(fontSizeByHand('120%', 20)).toBe('24px');
    expect(fontSizeByHand('1.25em', 16)).toBe('20px');
  });

  it('is nothing for a bare number, a length or no parent size', () => {
    for (const value of ['2', '20px', 'larger']) expect(fontSizeByHand(value, 16)).toBeNull();
    expect(fontSizeByHand('120%', Number.NaN)).toBeNull();
  });
});
