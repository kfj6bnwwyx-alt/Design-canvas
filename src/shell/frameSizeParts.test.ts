import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { fitsAfter, fullHeightOf, heightSourceOf, shownLayersOf, without } from './frameSizeParts.ts';

const frame = (extra: Partial<FrameModel> = {}): FrameModel => ({
  id: 'a',
  path: '/p',
  device: 'Laptop',
  x: 0,
  y: 0,
  ...extra,
});

describe('without', () => {
  it('leaves the others and the original alone', () => {
    const all = { a: 1, b: 2 };
    expect(without(all, 'a')).toEqual({ b: 2 });
    expect(all).toEqual({ a: 1, b: 2 });
  });
});

describe('shownLayersOf', () => {
  it('drops the screens that show a snapshot', () => {
    expect(shownLayersOf({ a: true, b: true, c: false }, 'a\nc')).toEqual({ b: true });
  });

  it('keeps everything when no snapshot is shown', () => {
    expect(shownLayersOf({ a: true }, '')).toEqual({ a: true });
    expect(shownLayersOf({ a: true }, null)).toEqual({ a: true });
  });
});

describe('fitsAfter', () => {
  it('follows a reading, and keeps the same object when it changes nothing', () => {
    const first = fitsAfter({}, 'a', '/p', { follow: { height: 300, viewport: 800 } });
    expect(first).toEqual({ a: { path: '/p', height: 300 } });
    expect(fitsAfter(first, 'a', '/p', { follow: { height: 300, viewport: 800 } })).toBe(first);
  });

  it('starts again from a page at another path', () => {
    const was = { a: { path: '/old', height: 300 } };
    expect(fitsAfter(was, 'a', '/new', { follow: { height: 300, viewport: 800 } })).toEqual({
      a: { path: '/new', height: 300 },
    });
  });

  it('marks a page that sizes itself to its window', () => {
    expect(fitsAfter({ a: { path: '/p', height: 300 } }, 'a', '/p', { window: true })).toEqual({
      a: { path: '/p', height: null },
    });
  });

  it('ignores a nudge, which is no business of the fits', () => {
    const was = { a: { path: '/p', height: 300 } };
    expect(fitsAfter(was, 'a', '/p', { nudge: true })).toBe(was);
  });
});

describe('heightSourceOf and fullHeightOf', () => {
  it('says where the height comes from', () => {
    expect(heightSourceOf(frame({ height: 500 }), {})).toBe('set');
    expect(heightSourceOf(frame(), { a: { path: '/p', height: null } })).toBe('window');
    expect(heightSourceOf(frame(), { a: { path: '/p', height: 300 } })).toBe('page');
    expect(heightSourceOf(frame(), {})).toBe('page');
  });

  it("gives the page's full height only to a screen that follows it", () => {
    const fits = { a: { path: '/p', height: 4000, full: 6000 } };
    expect(fullHeightOf(frame(), fits)).toBe(6000);
    expect(fullHeightOf(frame({ height: 500 }), fits)).toBeUndefined();
  });
});
