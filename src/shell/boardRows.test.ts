import { describe, expect, it } from 'vitest';
import { FRAME_GAP, type FrameModel } from '../model/board.ts';
import type { Box } from '../model/viewport.ts';
import { cornerOf, ROW_GAP, rowTops } from './boardArrange.ts';

const frame = (id: string, x: number, y: number): FrameModel => ({ id, path: '/', device: 'Desktop', x, y });
const box = (x: number, height: number, width = 100): Box => ({ x, y: 0, width, height });

describe('cornerOf', () => {
  it('is the top left of the set, each side from a different frame', () => {
    expect(cornerOf([frame('a', 100, 5), frame('b', 20, 90), frame('c', 300, 300)])).toEqual({ x: 20, y: 5 });
  });

  it("is the one frame's place for one frame", () => {
    expect(cornerOf([frame('a', 7, 9)])).toEqual({ x: 7, y: 9 });
  });

  it('works left of and above the origin', () => {
    expect(cornerOf([frame('a', -500, 10), frame('b', 10, -700)])).toEqual({ x: -500, y: -700 });
  });
});

describe('rowTops', () => {
  it('is nothing for no rows', () => {
    expect(rowTops(new Map(), 0, []).size).toBe(0);
  });

  it('starts the first row at the top, and each next row a row gap below the tallest of the one before', () => {
    const rows = new Map([
      [0, [box(0, 100), box(200, 300)]],
      [1, [box(0, 50)]],
      [2, [box(0, 10)]],
    ]);
    const tops = rowTops(rows, 40, []);
    expect(tops.get(0)).toBe(40);
    expect(tops.get(1)).toBe(40 + 300 + ROW_GAP);
    expect(tops.get(2)).toBe(40 + 300 + ROW_GAP + 50 + ROW_GAP);
  });

  it('goes by row number, not by the order the rows were put in', () => {
    const rows = new Map([
      [2, [box(0, 10)]],
      [0, [box(0, 100)]],
    ]);
    const tops = rowTops(rows, 0, []);
    expect(tops.get(0)).toBe(0);
    expect(tops.get(2)).toBe(100 + ROW_GAP);
  });

  it('puts a row below an obstacle it would cover, with a gap, and the rows after it below that', () => {
    const rows = new Map([
      [0, [box(0, 100)]],
      [1, [box(0, 100)]],
    ]);
    const obstacle = { x: 50, y: 20, width: 40, height: 60 };
    const tops = rowTops(rows, 0, [obstacle]);
    expect(tops.get(0)).toBe(80 + FRAME_GAP);
    expect(tops.get(1)).toBe(80 + FRAME_GAP + 100 + ROW_GAP);
  });

  it('leaves a row alone for an obstacle beside it, or only touching it', () => {
    const rows = new Map([[0, [box(0, 100)]]]);
    expect(rowTops(rows, 0, [{ x: 100, y: 0, width: 50, height: 50 }]).get(0)).toBe(0);
    expect(rowTops(rows, 0, [{ x: 500, y: 0, width: 50, height: 50 }]).get(0)).toBe(0);
    expect(rowTops(rows, 0, [{ x: 0, y: 100, width: 50, height: 50 }]).get(0)).toBe(0);
  });

  it("measures a box that is higher than the row's top (a label) from where the row starts", () => {
    const labelled = new Map([[0, [{ x: 0, y: -28, width: 100, height: 128 }]]]);
    // An obstacle that only reaches the label is in the way.
    expect(rowTops(labelled, 100, [{ x: 0, y: 60, width: 50, height: 20 }]).get(0)).toBeGreaterThan(100);
    expect(rowTops(labelled, 100, [{ x: 0, y: 0, width: 50, height: 20 }]).get(0)).toBe(100);
  });

  it('clears two obstacles one after the other when moving past the first lands on the second', () => {
    const rows = new Map([[0, [box(0, 100)]]]);
    const first = { x: 0, y: 0, width: 100, height: 100 };
    const second = { x: 0, y: 100 + FRAME_GAP, width: 100, height: 100 };
    expect(rowTops(rows, 0, [first, second]).get(0)).toBe(100 + FRAME_GAP + 100 + FRAME_GAP);
  });
});
