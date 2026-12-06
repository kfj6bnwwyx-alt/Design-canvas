import { describe, expect, it } from 'vitest';
import { pastSlop } from './clickSlop.ts';

describe('pastSlop', () => {
  it('is a click while the pointer stays within a few px of the press, in any direction', () => {
    expect(pastSlop({ x: 10, y: 10 }, { x: 10, y: 10 })).toBe(false);
    expect(pastSlop({ x: 10, y: 10 }, { x: 11, y: 10 })).toBe(false);
    expect(pastSlop({ x: 10, y: 10 }, { x: 8, y: 11 })).toBe(false);
  });

  it('is a drag from 3 px away', () => {
    expect(pastSlop({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(true);
    expect(pastSlop({ x: 0, y: 0 }, { x: -2, y: 2 })).toBe(false);
    expect(pastSlop({ x: 0, y: 0 }, { x: -3, y: -3 })).toBe(true);
  });
});
