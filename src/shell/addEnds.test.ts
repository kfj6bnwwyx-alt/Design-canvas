import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { addEnd, twinNotice, twinsOf } from './addEnds.ts';

const frame = (id: string, path: string, extra: Partial<FrameModel> = {}): FrameModel =>
  ({ id, path, device: 'Laptop', x: 0, y: 0, ...extra }) as FrameModel;

const nameOf = (f: FrameModel) => `${f.device} ${f.id}`;

describe('twinsOf', () => {
  it('finds the other ordinary screens of the page at the size, a hash route counted as its own page', () => {
    const mine = frame('a', '/orders');
    const frames = [
      mine,
      frame('b', '/orders#top'),
      frame('c', '/orders', { device: 'Mobile' }),
      frame('d', '/orders', { variant: { name: 'v', of: 'a' } }),
      frame('e', '/other'),
    ];
    expect(twinsOf(frames, mine).map((f) => f.id)).toEqual(['b']);
    expect(twinsOf([frame('x', '/#/a'), frame('y', '/#/b')], frame('x', '/#/a'))).toEqual([]);
  });

  it('says none for a variant', () => {
    const v = frame('v', '/orders', { variant: { name: 'v', of: 'a' } });
    expect(twinsOf([v, frame('b', '/orders')], v)).toEqual([]);
  });
});

describe('addEnd', () => {
  it('is null for a screen where it was asked to be, or gone', () => {
    expect(addEnd([frame('a', '/orders')], 'a', '/orders', nameOf)).toBeNull();
    expect(addEnd([], 'a', '/orders', nameOf)).toBeNull();
  });

  it('gives where the screen is and who else is there', () => {
    const frames = [frame('b', '/orders'), frame('a', '/orders')];
    expect(addEnd(frames, 'a', '/old', nameOf)).toEqual({ page: '/orders', sharedWith: ['Laptop b'] });
  });

  it('gives the address with no one sharing it when the screen is alone there', () => {
    expect(addEnd([frame('a', '/orders')], 'a', '/old', nameOf)).toEqual({ page: '/orders', sharedWith: [] });
  });
});

describe('twinNotice', () => {
  it('names who already shows the address, and is silent when no one does', () => {
    expect(twinNotice('Laptop (2)', '/old', { page: '/orders', sharedWith: ['Laptop'] })).toBe(
      'Laptop (2) was added at /old, which the app sends to /orders, where Laptop already shows it at this size. Delete one of them.',
    );
    expect(twinNotice('Laptop (2)', '/old', { page: '/orders', sharedWith: ['A', 'B'] })).toContain('2 other screens');
    expect(twinNotice('Laptop', '/old', { page: '/orders', sharedWith: [] })).toBeNull();
  });
});
