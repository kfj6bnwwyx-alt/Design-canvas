import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { editPagesFor } from '../model/editPages.ts';
import { draftPage } from '../shared/drafts.ts';
import { knownFrom } from '../shared/routeSetting.ts';
import { routeOffer } from './routeOffer.ts';

const frame = (path: string, variant?: FrameModel['variant']): FrameModel => ({
  id: path,
  path,
  device: 'Laptop',
  x: 0,
  y: 0,
  ...(variant && { variant }),
});
const unread = (setting = {}) => editPagesFor(knownFrom({ read: false, paths: [], patterns: [], setting }));
const one = frame('/orders/1');

describe('routeOffer', () => {
  it('asks about a page that differs in one segment, one with a number first', () => {
    expect(routeOffer(one, [one, frame('/about'), frame('/orders/2')], unread())).toEqual({
      like: '/orders/2',
      route: '/orders/:id',
    });
    expect(routeOffer(one, [one, frame('/orders/new'), frame('/orders/2')], unread())?.like).toBe('/orders/2');
    expect(routeOffer(one, [one, frame('/orders/new')], unread())?.like).toBe('/orders/new');
  });

  it('asks nothing where the routes were read, or before that is known', () => {
    const frames = [one, frame('/orders/2')];
    expect(routeOffer(one, frames, editPagesFor(knownFrom({ read: true, paths: [], patterns: [] })))).toBeNull();
    expect(routeOffer(one, frames, editPagesFor(knownFrom(null)))).toBeNull();
  });

  it('asks nothing once it was answered, either way', () => {
    const frames = [one, frame('/orders/2')];
    expect(routeOffer(one, frames, unread({ same: ['/orders/:id'] }))).toBeNull();
    expect(routeOffer(one, frames, unread({ same: ['/orders/:id'], apart: ['/orders/:id'] }))).toBeNull();
  });

  it('leaves out variants and drafts', () => {
    const v = frame('/orders/2', { name: 'V', of: 'x' });
    const drafts = [frame(draftPage('a')), frame(draftPage('b'))];
    expect(routeOffer(one, [one, v], unread())).toBeNull();
    expect(routeOffer(v, [one, v], unread())).toBeNull();
    expect(routeOffer(drafts[0], drafts, unread())).toBeNull();
  });
});
