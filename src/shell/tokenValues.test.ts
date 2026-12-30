import { describe, expect, it } from 'vitest';
import { sameCssValue, sameTokenValue, sameTokenValueExactly } from './tokenValues.ts';

describe('sameTokenValue', () => {
  it('takes the same text, whatever the case and spacing', () => {
    expect(sameTokenValue('4px  8px', '4px 8px')).toBe(true);
    expect(sameTokenValue('Sans-Serif', 'sans-serif')).toBe(true);
  });

  it('takes a colour in another notation', () => {
    expect(sameTokenValue('#ff0000', 'rgb(255, 0, 0)')).toBe(true);
    expect(sameTokenValue('#f00', 'rgb(255 0 0)')).toBe(true);
    expect(sameTokenValue('#ff0000', '#00ff00')).toBe(false);
  });

  it('takes a length in another notation: rem against px, a number against its decimal', () => {
    expect(sameTokenValue('1rem', '16px')).toBe(true);
    expect(sameTokenValue('1.5', '1.50')).toBe(true);
    expect(sameTokenValue('0', '0px')).toBe(true);
    expect(sameTokenValue('1rem', '18px')).toBe(false);
    expect(sameTokenValue('50%', '50%')).toBe(true);
    expect(sameTokenValue('50%', '5rem')).toBe(false);
  });

  it('takes each part of a list on its own', () => {
    expect(sameTokenValue('0.5rem 16px', '8px 1rem')).toBe(true);
    expect(sameTokenValue('1rem 2px', '16px')).toBe(false);
  });
});

describe('sameTokenValueExactly', () => {
  it('takes one value written two ways, and nothing near it', () => {
    expect(sameTokenValueExactly('#ff0000', 'rgb(255, 0, 0)')).toBe(true);
    expect(sameTokenValueExactly('#F00', ' rgb(255 0 0) ')).toBe(true);
    expect(sameTokenValueExactly('1rem', '16px')).toBe(true);
    expect(sameTokenValueExactly('0.5rem 16px', '8px 1rem')).toBe(true);
    expect(sameTokenValueExactly('#ff0000', '#fe0000')).toBe(false);
    expect(sameTokenValueExactly('16px', '16.4px')).toBe(false);
    expect(sameTokenValueExactly('1.5', '1.51')).toBe(false);
  });
});

describe('vivid colours', () => {
  it('are two values where only a screen’s clipping makes them one', () => {
    const [was, now] = ['oklch(0.50 0.2 120)', 'oklch(0.50 0.21 120)'];
    expect(sameTokenValueExactly(was, now)).toBe(false);
    expect(sameCssValue(was, now)).toBe(false);
    expect(sameTokenValueExactly(was, 'oklch(50% 0.2 120)')).toBe(true);
  });
});
