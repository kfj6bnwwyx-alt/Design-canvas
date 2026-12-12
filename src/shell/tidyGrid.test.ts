import { describe, expect, it } from 'vitest';
import { FRAME_GAP, type FrameModel } from './board.ts';
import { ROW_GAP } from './boardArrange.ts';
import { tidyUp } from './tidyGrid.ts';
import { LABEL_SPACE } from './viewport.ts';

const frame = (id: string, x: number, y: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Mobile',
  x,
  y,
  ...more,
});

describe('tidyUp', () => {
  it('keeps the left-to-right order and spaces frames evenly on one row', () => {
    const tidy = tidyUp([frame('b', 900, 120), frame('a', 10, 30), frame('c', 2000, -50, { device: 'Tablet' })]);
    expect(tidy.map((f) => [f.id, f.x, f.y])).toEqual([
      ['b', 10 + 390 + FRAME_GAP, -50],
      ['a', 10, -50],
      ['c', 10 + 2 * (390 + FRAME_GAP), -50],
    ]);
  });

  it('wraps into rows when one row would be very wide, rows apart by the tallest in each', () => {
    const frames = [0, 1, 2, 3, 4].map((i) => frame(`f${i}`, i * 500, 100, { height: 400 + i }));
    const tidy = tidyUp(frames, {}, 2 * 390 + FRAME_GAP);
    const at = (id: string) => tidy.find((f) => f.id === id);
    expect([at('f0')?.x, at('f1')?.x, at('f2')?.x]).toEqual([0, 390 + FRAME_GAP, 0]);
    expect(at('f2')?.y).toBe(100 + 401 + LABEL_SPACE + ROW_GAP);
    expect(at('f3')?.y).toBe(at('f2')?.y);
    expect(at('f4')?.y).toBe(100 + 401 + LABEL_SPACE + ROW_GAP + 403 + LABEL_SPACE + ROW_GAP);
    expect(at('f0')?.y).toBe(100);
  });

  it('keeps a size set together in one row', () => {
    const set = { sizeSet: 's' };
    const frames = [frame('a', 0, 0), frame('s1', 500, 0, set), frame('x', 600, 0), frame('s2', 1000, 0, set)];
    const tidy = tidyUp(frames, {}, 2 * 390 + FRAME_GAP);
    const at = (id: string) => tidy.find((f) => f.id === id);
    expect(at('s1')?.y).toBe(at('s2')?.y);
    expect(at('s2')?.x).toBe((at('s1')?.x ?? 0) + 390 + FRAME_GAP);
    expect(at('a')?.y).toBeLessThan(at('s1')?.y ?? 0);
    expect(at('x')?.y).toBeGreaterThan(at('s1')?.y ?? 0);
  });

  it('is a no-op for no frames', () => {
    expect(tidyUp([])).toEqual([]);
  });
});
