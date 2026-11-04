import { describe, expect, it } from 'vitest';
import { hexToRgb, isTransparent, rgbToHex } from './colors.ts';

describe('colours', () => {
  it('reads computed colours as hex', () => {
    expect(rgbToHex('rgb(31, 111, 235)')).toBe('#1f6feb');
    expect(rgbToHex('rgba(1, 2, 3, 0.5)')).toBe('#010203');
    expect(rgbToHex('oklch(0.5 0.1 200)')).toBeNull();
  });

  it('writes hex the way a browser reports it, so verification can compare', () => {
    expect(hexToRgb('#1f6feb')).toBe('rgb(31, 111, 235)');
  });

  it('knows an unset background', () => {
    expect(isTransparent('rgba(0, 0, 0, 0)')).toBe(true);
    expect(isTransparent('rgba(0, 0, 0, 0.5)')).toBe(false);
    expect(isTransparent('rgb(0, 0, 0)')).toBe(false);
  });
});
