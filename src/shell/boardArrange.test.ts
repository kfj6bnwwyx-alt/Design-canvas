import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { storyPath } from '../shared/stories.ts';
import { arrangeScreens, newScreens, screensToRemove } from './boardArrange.ts';

let n = 0;
const screen = (path: string, device: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id: `f${++n}`,
  path,
  device,
  x: n * 500,
  y: 40,
  ...more,
});

const at = (frames: FrameModel[], path: string, device: string) => {
  const f = frames.find((x) => x.path === path && x.device === device);
  return f && { x: f.x, y: f.y };
};

const mixed = () => [
  screen('/orders', 'Mobile'),
  screen('/settings', 'Laptop'),
  screen('/orders', 'Laptop'),
  screen('/settings', 'Mobile'),
];

describe('arrangeScreens', () => {
  it('gives each page a row, with sizes in the same columns, widest first', () => {
    const out = arrangeScreens(mixed(), {}, { by: 'page' });
    const orders = at(out, '/orders', 'Laptop');
    expect(at(out, '/orders', 'Mobile')?.y).toBe(orders?.y);
    expect(at(out, '/orders', 'Mobile')?.x).toBeGreaterThan(orders?.x ?? 0);
    expect(at(out, '/settings', 'Laptop')?.x).toBe(orders?.x);
    expect(at(out, '/settings', 'Mobile')?.x).toBe(at(out, '/orders', 'Mobile')?.x);
    expect(at(out, '/settings', 'Laptop')?.y).toBeGreaterThan(orders?.y ?? 0);
  });

  it('gives each size a row when asked', () => {
    const out = arrangeScreens(mixed(), {}, { by: 'device' });
    expect(at(out, '/settings', 'Laptop')?.y).toBe(at(out, '/orders', 'Laptop')?.y);
    expect(at(out, '/orders', 'Mobile')?.y).toBeGreaterThan(at(out, '/orders', 'Laptop')?.y ?? 0);
  });

  it('follows the order asked for, with the rest after', () => {
    const frames = [screen('/a', 'Laptop'), screen('/b', 'Laptop'), screen('/c', 'Laptop')];
    const out = arrangeScreens(frames, {}, { by: 'page', pages: ['/c', '/nothing'] });
    const y = (p: string) => at(out, p, 'Laptop')?.y ?? 0;
    expect(y('/c')).toBeLessThan(y('/a'));
    expect(y('/a')).toBeLessThan(y('/b'));
  });

  it('never overlaps, with tall pages and a second screen at one size', () => {
    const frames = [
      screen('/a', 'Laptop'),
      screen('/a', 'Laptop', { variant: { name: 'B', of: 'x' } }),
      screen('/b', 'Mobile'),
    ];
    const out = arrangeScreens(frames, { [frames[0].id]: { width: 1280, height: 3000 } }, { by: 'page' });
    expect(out[1].x).toBeGreaterThanOrEqual(out[0].x + 1280);
    expect(out[2].y).toBeGreaterThanOrEqual(out[0].y + 3000);
  });

  it('keeps the board where it was, and copes with nothing', () => {
    const frames = [screen('/a', 'Laptop', { x: 100, y: 200 })];
    expect(arrangeScreens(frames, {}, { by: 'page' })[0]).toMatchObject({ x: 100, y: 200 });
    expect(arrangeScreens([], {}, { by: 'page' })).toEqual([]);
  });

  it('keeps a set of sizes in one row when rows are pages, even where its screens went to other pages', () => {
    const split = [
      screen('/a', 'Laptop', { sizeSet: 's2' }),
      screen('/b', 'Mobile', { sizeSet: 's2' }),
      screen('/c', 'Laptop'),
    ];
    const out = arrangeScreens(split, {}, { by: 'page' });
    expect(at(out, '/b', 'Mobile')?.y).toBe(at(out, '/a', 'Laptop')?.y);
    expect(at(out, '/b', 'Mobile')?.x).toBeGreaterThan(at(out, '/a', 'Laptop')?.x ?? 0);
    expect(at(out, '/c', 'Laptop')?.y).toBeGreaterThan(at(out, '/a', 'Laptop')?.y ?? 0);
  });

  it('leaves a set split when rows are sizes, which is what that layout asks for', () => {
    const frames = [screen('/a', 'Laptop', { sizeSet: 's3' }), screen('/a', 'Mobile', { sizeSet: 's3' })];
    const out = arrangeScreens(frames, {}, { by: 'device' });
    expect(at(out, '/a', 'Mobile')?.y).toBeGreaterThan(at(out, '/a', 'Laptop')?.y ?? 0);
  });

  it('puts hash routes in rows of their own', () => {
    const frames = [screen('/#/orders', 'Laptop'), screen('/#/settings', 'Laptop')];
    const out = arrangeScreens(frames, {}, { by: 'page' });
    expect(at(out, '/#/settings', 'Laptop')?.y).toBeGreaterThan(at(out, '/#/orders', 'Laptop')?.y ?? 0);
  });
});

describe('newScreens', () => {
  it('makes a block to the right of the board, leaving the board alone', () => {
    const board = { frames: [screen('/old', 'Laptop', { x: 0, y: 40 })], notes: [], connectors: [] };
    const made = newScreens(board, {}, [
      { path: '/a', device: 'Laptop' },
      { path: '/a', device: 'Mobile' },
      { path: '/b', device: 'Laptop', name: 'B' },
    ]);
    expect(made[0].x).toBeGreaterThanOrEqual(1280);
    expect(made[0].y).toBe(40);
    expect(made[1].y).toBe(made[0].y);
    expect(made[1].x).toBeGreaterThan(made[0].x);
    expect(made[2].x).toBe(made[0].x);
    expect(made[2].y).toBeGreaterThan(made[0].y);
    expect(made[2].name).toBe('B');
    expect(new Set(made.map((f) => f.id)).size).toBe(3);
  });
});

describe('screensToRemove', () => {
  it('finds a page at a size, or at every size', () => {
    const frames = mixed();
    expect(
      screensToRemove(frames, '/orders')
        .map((f) => f.device)
        .sort(),
    ).toEqual(['Laptop', 'Mobile']);
    expect(screensToRemove(frames, '/orders', 'Mobile')).toHaveLength(1);
    expect(screensToRemove(frames, '/nothing')).toEqual([]);
  });

  it('takes one screen by its id, though another shows the same', () => {
    const frames = [screen('/a', 'Laptop'), screen('/a', 'Laptop')];
    expect(screensToRemove(frames, '/a', undefined, frames[1].id)).toEqual([frames[1]]);
  });

  it('leaves variants, which hold edits of their own', () => {
    expect(screensToRemove([screen('/a', 'Laptop', { variant: { name: 'B', of: 'x' } })], '/a')).toEqual([]);
  });
});

describe('arrangeScreens with stories', () => {
  const button = ['primary', 'hover', 'disabled'].map((n) => storyPath(`forms-button--${n}`));
  const input = ['empty', 'filled'].map((n) => storyPath(`forms-input--${n}`));
  const stories = (device: string) =>
    [button[0], input[0], button[1], input[1], button[2]].map((path) => screen(path, device));

  it('gives each component a row, its states left to right in the order they came', () => {
    const out = arrangeScreens(stories('Laptop'), {}, { by: 'page' });
    const pos = (p: string) => at(out, p, 'Laptop') as { x: number; y: number };
    expect(new Set(button.map((p) => pos(p).y)).size).toBe(1);
    expect(new Set(input.map((p) => pos(p).y)).size).toBe(1);
    expect(pos(input[0]).y).toBeGreaterThan(pos(button[0]).y);
    expect(pos(button[1]).x).toBeGreaterThan(pos(button[0]).x);
    expect(pos(button[2]).x).toBeGreaterThan(pos(button[1]).x);
    expect(pos(input[1]).x).toBeGreaterThan(pos(input[0]).x);
    expect(pos(input[0]).x).toBe(pos(button[0]).x);
  });

  it('holds every state at one size before the next size in a row', () => {
    const out = arrangeScreens([...stories('Mobile'), ...stories('Laptop')], {}, { by: 'page' });
    const x = (p: string, d: string) => at(out, p, d)?.x ?? Number.NaN;
    const row = [...button.map((p) => x(p, 'Laptop')), ...button.map((p) => x(p, 'Mobile'))];
    expect(row).toEqual([...row].sort((a, b) => a - b));
    expect(new Set(row).size).toBe(6);
    expect(at(out, button[0], 'Mobile')?.y).toBe(at(out, button[2], 'Laptop')?.y);
  });

  it('brings a whole row first when one of its stories is asked for', () => {
    const out = arrangeScreens(stories('Laptop'), {}, { by: 'page', pages: [input[1]] });
    const y = (p: string) => at(out, p, 'Laptop')?.y ?? Number.NaN;
    expect(y(input[0])).toBe(y(input[1]));
    expect(y(input[0])).toBeLessThan(y(button[0]));
  });

  it('keeps a column for each story when rows are by size', () => {
    const out = arrangeScreens([...stories('Laptop'), ...stories('Mobile')], {}, { by: 'device' });
    for (const p of [...button, ...input]) expect(at(out, p, 'Mobile')?.x).toBe(at(out, p, 'Laptop')?.x);
  });
});

describe('arrangeScreens with pages and stories together', () => {
  const stories = ['primary', 'hover', 'disabled'].map((n) => screen(storyPath(`forms-button--${n}`), 'Laptop'));
  const pages = () => [screen('/', 'Laptop', { x: 0 }), screen('/', 'Mobile'), screen('/settings', 'Mobile')];
  const xs = (out: FrameModel[], of: FrameModel[]) => of.map((f) => out.find((o) => o.id === f.id)?.x);

  it('lays pages where they would be with no stories on the board', () => {
    const own = pages();
    const alone = arrangeScreens(own, {}, { by: 'page' });
    const mixed = arrangeScreens([own[0], ...stories, ...own.slice(1)], {}, { by: 'page' });
    expect(xs(mixed, own)).toEqual(xs(alone, own));
    const y = (id: string) => mixed.find((f) => f.id === id)?.y ?? Number.NaN;
    expect(y(stories[0].id)).toBeGreaterThan(y(own[0].id));
    expect(y(own[2].id)).toBeGreaterThan(y(stories[0].id));
  });

  it('keeps the width of a page out of the stories and of a story out of the pages', () => {
    const own = pages();
    const wide = { [own[0].id]: { width: 4000, height: 800 }, [stories[0].id]: { width: 3000, height: 800 } };
    const out = arrangeScreens([...own, ...stories], wide, { by: 'page' });
    expect(xs(out, own)).toEqual(xs(arrangeScreens(own, wide, { by: 'page' }, [], { x: 0, y: 40 }), own));
    const only = arrangeScreens(stories, wide, { by: 'page' }, [], { x: 0, y: 40 });
    expect(xs(out, stories)).toEqual(xs(only, stories));
  });
});
