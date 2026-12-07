import { describe, expect, it } from 'vitest';
import { clampInto, outside, sideOf } from './dragSelect.ts';

const rect = { left: 100, top: 50, right: 300, bottom: 150 };

describe('dragSelect', () => {
  it('draws a point past any edge in to just inside it', () => {
    expect(clampInto({ x: 500, y: 100 }, rect)).toEqual({ x: 299, y: 100 });
    expect(clampInto({ x: 0, y: 0 }, rect)).toEqual({ x: 101, y: 51 });
    expect(clampInto({ x: 200, y: 900 }, rect)).toEqual({ x: 200, y: 149 });
  });

  it('keeps a point already inside where it is', () => {
    expect(clampInto({ x: 150, y: 90 }, rect)).toEqual({ x: 150, y: 90 });
  });

  it('copes with a rect narrower than the inset', () => {
    const p = clampInto({ x: 9, y: 9 }, { left: 5, top: 5, right: 5, bottom: 5 });
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });

  it('says when a point is out past the rect', () => {
    expect(outside({ x: 301, y: 100 }, rect)).toBe(true);
    expect(outside({ x: 300, y: 100 }, rect)).toBe(false);
    expect(outside({ x: 200, y: 49 }, rect)).toBe(true);
  });
});

describe('sideOf', () => {
  it('is the start above the field or left of its line, else the end', () => {
    expect(sideOf({ x: 200, y: 10 }, rect)).toBe('start');
    expect(sideOf({ x: 10, y: 100 }, rect)).toBe('start');
    expect(sideOf({ x: 500, y: 100 }, rect)).toBe('end');
    expect(sideOf({ x: 200, y: 500 }, rect)).toBe('end');
  });
});
