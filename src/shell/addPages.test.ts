import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { draftPage } from '../shared/drafts.ts';
import { newScreenName, otherSizes, pagesToOffer, screensToAdd } from './addPages.ts';

const screen = (path: string, device: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id: `${path}:${device}`,
  path,
  device,
  x: 0,
  y: 0,
  ...more,
});

describe('pagesToOffer', () => {
  it('says which are on the board, and leaves drafts out', () => {
    const frames = [screen('/a', 'Laptop')];
    expect(pagesToOffer(['/a', '/b', draftPage('idea')], frames)).toEqual([
      { page: '/a', onBoard: true },
      { page: '/b', onBoard: false },
    ]);
  });

  it('adds the pages the project names after the linked ones, with their source, once each', () => {
    const frames = [screen('/c', 'Laptop')];
    expect(
      pagesToOffer(['/a'], frames, [
        { path: '/a', from: 'sitemap' },
        { path: '/c', from: 'files' },
        { path: '/d', from: 'sitemap' },
        { path: draftPage('idea'), from: 'files' },
      ]),
    ).toEqual([
      { page: '/a', onBoard: false },
      { page: '/c', onBoard: true, from: 'files' },
      { page: '/d', onBoard: false, from: 'sitemap' },
    ]);
  });
});

describe('newScreenName', () => {
  it('reads a path as a name', () => {
    expect(newScreenName('/')).toBe('Home');
    expect(newScreenName('/orders/')).toBe('Orders');
    expect(newScreenName('/#/orders')).toBe('Orders');
    expect(newScreenName('/#/')).toBe('Home');
    expect(newScreenName('/docs#intro')).toBe('Docs');
    expect(newScreenName('/team-members')).toBe('Team members');
    expect(newScreenName('/shop/big_sale.html?x=1')).toBe('Big sale');
    expect(newScreenName('/caf%C3%A9')).toBe('Café');
    expect(newScreenName('/100%')).toBe('100%');
  });
});

describe('screensToAdd', () => {
  it('gives each page each size, without repeating what is there', () => {
    const out = screensToAdd([screen('/a', 'Laptop')], ['/a', '/b'], ['Laptop', 'Mobile']);
    expect(out.map((s) => `${s.path} ${s.device}`)).toEqual(['/a Mobile', '/b Laptop', '/b Mobile']);
    expect(out[0].name).toBe('A');
  });

  it('counts a variant as something else', () => {
    const variant = screen('/a', 'Laptop', { variant: { name: 'B', of: 'x' } });
    expect(screensToAdd([variant], ['/a'], ['Laptop'])).toHaveLength(1);
  });

  it('stops when the board is full', () => {
    const full = Array.from({ length: 49 }, (_, i) => screen(`/p${i}`, 'Laptop'));
    expect(screensToAdd(full, ['/x', '/y'], ['Laptop'])).toHaveLength(1);
    expect(screensToAdd([...full, screen('/z', 'Laptop')], ['/x'], ['Laptop'])).toEqual([]);
  });
});

describe('otherSizes', () => {
  it('adds the sizes that are missing, under the same name', () => {
    const frame = screen('/a', 'Laptop', { name: 'Orders' });
    expect(otherSizes(frame, [frame, screen('/a', 'Mobile')], ['Desktop', 'Laptop', 'Mobile'])).toEqual([
      { path: '/a', device: 'Desktop', name: 'Orders' },
    ]);
  });

  it('has nothing to add when every size is there', () => {
    const frame = screen('/a', 'Laptop');
    expect(otherSizes(frame, [frame], ['Laptop'])).toEqual([]);
  });
});
