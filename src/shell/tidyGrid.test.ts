import { describe, expect, it } from 'vitest';
import { FRAME_GAP, type FrameModel } from '../model/board.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { storyPath } from '../shared/stories.ts';
import { ROW_GAP } from './boardArrange.ts';
import { tidyUp } from './tidyGrid.ts';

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
    expect(at('a').y).toBeGreaterThan(at('page').y);
  });

  it('gives each component a row of its own, after the pages', () => {
    const tidy = tidyUp([
      story('a', 0, 'button'),
      story('b', 500, 'button'),
      story('c', 1000, 'input'),
      story('d', 1500, 'input'),
      frame('p', 2000, 0),
      frame('q', 2500, 0),
    ]);
    const at = (id: string) => tidy.find((f) => f.id === id) as FrameModel;
    expect([at('b').y, at('d').y, at('q').y]).toEqual([at('a').y, at('c').y, at('p').y]);
    expect(at('a').y).toBeGreaterThan(at('p').y);
    expect(at('c').y).toBeGreaterThan(at('a').y);
    expect([at('p').x, at('a').x, at('c').x, at('q').x]).toEqual([2000, 2000, 2000, 2000 + 390 + FRAME_GAP]);
  });

  it('orders the components by place, top to bottom', () => {
    const tidy = tidyUp([story('a', 0, 'button', { y: 900 }), story('b', 500, 'input')]);
    const at = (id: string) => tidy.find((f) => f.id === id) as FrameModel;
    expect(at('a').y).toBeGreaterThan(at('b').y);
  });

  /** Two pages and a size set, with components of two and of eighteen Mobile states (wider than a row may be). */
  const mixed = (x: number, y: number) => {
    const set = { sizeSet: 's' };
    const pages = [
      frame('p', 0, 1000),
      frame('s1', 500, 1000, set),
      frame('s2', 1000, 1000, set),
      frame('q', 1500, 1000),
    ];
    const wide = Array.from({ length: 18 }, (_, i) => story(`w${i}`, x + i * 500, 'wide', { y }));
    const small = [story('a', x, 'button', { y: y + 2000 }), story('b', x + 500, 'button', { y: y + 2000 })];
    return { pages, frames: [...pages, ...small, ...wide] };
  };

  for (const [where, x, y] of [
    ['right of', 3000, 1000],
    ['above', 0, -5000],
  ] as const) {
    it(`is the same pressed twice, with stories ${where} the pages`, () => {
      const once = tidyUp(mixed(x, y).frames);
      expect(tidyUp(once)).toEqual(once);
    });

    it(`puts the pages where it would without the stories ${where} them`, () => {
      const { pages, frames } = mixed(x, y);
      const ids = new Set(pages.map((f) => f.id));
      expect(tidyUp(frames).filter((f) => ids.has(f.id))).toEqual(tidyUp(pages));
    });
  }

  it("keeps a story shown at several sizes in its component's row", () => {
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
    expect(new Set(tidy.map((f) => f.y)).size).toBe(1);
    const inOrder = [...tidy].sort((a, b) => a.x - b.x).map((f) => f.id);
    expect(inOrder).toEqual(['a', 'b', 'c', 'b2']);
  });
});
