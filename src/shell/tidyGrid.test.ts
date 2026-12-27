import { describe, expect, it } from 'vitest';
import { storyPath } from '../shared/stories.ts';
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

describe('tidyUp with stories', () => {
  const story = (id: string, x: number, component: string, more: Partial<FrameModel> = {}) =>
    frame(id, x, 0, { path: storyPath(`${component}--${id}`), ...more });
  const max = 2 * 390 + FRAME_GAP;

  it("keeps a component's states in one row, in x order, however wide", () => {
    const tidy = tidyUp(
      [story('c', 900, 'button'), frame('page', 100, 0), story('a', 0, 'button'), story('b', 500, 'button')],
      {},
      max,
    );
    const at = (id: string) => tidy.find((f) => f.id === id) as FrameModel;
    expect([at('b').y, at('c').y]).toEqual([at('a').y, at('a').y]);
    expect([at('b').x, at('c').x]).toEqual([at('a').x + 390 + FRAME_GAP, at('a').x + 2 * (390 + FRAME_GAP)]);
    expect(at('page').y).toBeGreaterThan(at('a').y);
  });

  it('gives each component a unit of its own', () => {
    const tidy = tidyUp([story('a', 0, 'button'), story('b', 500, 'input'), story('c', 1000, 'button')], {}, max);
    const at = (id: string) => tidy.find((f) => f.id === id) as FrameModel;
    expect(at('c').y).toBe(at('a').y);
    expect(at('c').x).toBe(at('a').x + 390 + FRAME_GAP);
    expect(at('b').y).toBeGreaterThan(at('a').y);
  });

  it('lets a story shown at several sizes follow its set, apart from its component', () => {
    const set = { sizeSet: 's' };
    const tidy = tidyUp(
      [
        story('a', 0, 'button'),
        story('b', 500, 'button', set),
        story('c', 1000, 'button'),
        story('b', 1500, 'button', { ...set, id: 'b2' }),
      ],
      {},
      max,
    );
    const at = (id: string) => tidy.find((f) => f.id === id) as FrameModel;
    expect(at('c').x).toBe(at('a').x + 390 + FRAME_GAP);
    expect(at('b').y).toBeGreaterThan(at('a').y);
    expect([at('b2').y, at('b2').x]).toEqual([at('b').y, at('b').x + 390 + FRAME_GAP]);
  });
});
