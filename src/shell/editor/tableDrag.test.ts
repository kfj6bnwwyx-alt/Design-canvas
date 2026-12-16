import { describe, expect, it } from 'vitest';
import { dropEdge, slotAt } from './tableDrag.ts';

const spans = [
  { start: 0, end: 30 },
  { start: 30, end: 60 },
  { start: 60, end: 90 },
];

describe('the slot a drag is over', () => {
  it('is the one holding the pointer, and the first or last beyond them', () => {
    expect(slotAt(spans, 45)).toBe(1);
    expect(slotAt(spans, 30)).toBe(1);
    expect(slotAt(spans, -20)).toBe(0);
    expect(slotAt(spans, 500)).toBe(2);
  });

  it('is never above the first place a row may go', () => {
    expect(slotAt(spans, 5, 1)).toBe(1);
    expect(slotAt(spans, 75, 1)).toBe(2);
  });
});

describe('the line showing a drop', () => {
  it('is at the far edge of where the thing goes: past it, going down or right; before it, going up or left', () => {
    expect(dropEdge(spans, 0, 2)).toBe(90);
    expect(dropEdge(spans, 2, 0)).toBe(0);
    expect(dropEdge(spans, 1, 2)).toBe(90);
    expect(dropEdge(spans, 1, 5)).toBe(0);
  });
});
