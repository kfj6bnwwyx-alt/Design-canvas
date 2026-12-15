import { describe, expect, it } from 'vitest';
import { isDefaultColor } from './tailwindColors.ts';

const FAMILIES =
  'slate gray zinc neutral stone red orange amber yellow lime green emerald teal cyan sky blue indigo violet purple fuchsia pink rose'.split(
    ' ',
  );

describe('isDefaultColor', () => {
  it('knows the keyword colours, in either version', () => {
    for (const name of ['black', 'white', 'transparent', 'current', 'inherit']) {
      expect(isDefaultColor(name, false), name).toBe(true);
      expect(isDefaultColor(name, true), name).toBe(true);
    }
  });

  it('knows every family at every shade, and nothing between or beyond', () => {
    for (const shade of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]) {
      expect(isDefaultColor(`red-${shade}`, false)).toBe(true);
      expect(isDefaultColor(`slate-${shade}`, true)).toBe(true);
      expect(isDefaultColor(`rose-${shade}`, true)).toBe(true);
    }
    for (const name of ['red-150', 'red-1000', 'red-0', 'red-', 'red-500-500', 'red', 'slate']) {
      expect(isDefaultColor(name, true), name).toBe(false);
    }
  });

  it('keeps to the 22 families both versions share', () => {
    expect(FAMILIES).toHaveLength(22);
    for (const family of FAMILIES) expect(isDefaultColor(`${family}-500`, false), family).toBe(true);
  });

  it('gives Tailwind 4 its newer neutrals and Tailwind 3 not', () => {
    for (const family of ['mauve', 'olive', 'mist', 'taupe']) {
      expect(isDefaultColor(`${family}-500`, true), family).toBe(true);
      expect(isDefaultColor(`${family}-500`, false), family).toBe(false);
    }
  });

  it('refuses what other utilities are called, and what only looks like a colour', () => {
    for (const name of [
      'noise',
      'cover',
      'gradient-to-r',
      'primary',
      'redd-500',
      'Red-500',
      'constructor',
      '__proto__',
      '',
    ]) {
      expect(isDefaultColor(name, true), name).toBe(false);
    }
  });
});
