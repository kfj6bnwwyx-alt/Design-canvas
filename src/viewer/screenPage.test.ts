import { describe, expect, it } from 'vitest';
import type { ScreenSource } from '../shared/published.ts';
import { canvasPage, linkedPages, pathOf } from './screenPage.ts';

const draft: ScreenSource = { kind: 'draft', file: 'drafts/home.html' };
const live: ScreenSource = { kind: 'live', url: 'https://example.com/shop/orders?tab=open' };
const frame = { id: 'f_a', path: '/orders?tab=open', device: 'Laptop', x: 0, y: 0 };

describe('pathOf', () => {
  it('reads the path, query and hash of an address', () => {
    expect(pathOf('https://example.com/a/b?x=1#top')).toBe('/a/b?x=1#top');
    expect(pathOf('not a url')).toBeNull();
  });
});

describe('canvasPage', () => {
  it('names a draft by the canvas’s page for it, wherever it was published', () => {
    const draftFrame = { path: '/__canvas-draft/home' };
    expect(canvasPage(draftFrame, draft, '/board/drafts/home.html')).toBe('/__canvas-draft/home');
  });

  it('names a live screen still on its published address by the screen’s page, its hash aside', () => {
    expect(canvasPage(frame, live, '/shop/orders?tab=open')).toBe('/orders?tab=open');
    expect(canvasPage(frame, live, '/shop/orders?tab=open#list')).toBe('/orders?tab=open');
  });

  it('names a live screen moved to another #/route by where it is now', () => {
    const app = { path: '/#/orders' };
    const hashed: ScreenSource = { kind: 'live', url: 'https://example.com/shop/#/orders' };
    expect(canvasPage(app, hashed, '/shop/#/orders')).toBe('/#/orders');
    expect(canvasPage(app, hashed, '/shop/#/settings')).toBe('/shop/#/settings');
  });

  it('names a live screen followed elsewhere by where it is now', () => {
    expect(canvasPage(frame, live, '/shop/orders/42')).toBe('/shop/orders/42');
  });
});

describe('linkedPages', () => {
  it('gives each linked screen its page as the canvas names it, and none to the rest', () => {
    const frames = [frame, { ...frame, id: 'f_b', path: '/__canvas-draft/home' }, { ...frame, id: 'f_c' }];
    const sources = { f_a: live, f_b: draft, f_c: live };
    const links = { f_a: 'https://example.com/shop/orders?tab=open', f_b: 'http://board.test/b/drafts/home.html' };
    expect(linkedPages(frames, sources, links)).toEqual({ f_a: '/orders?tab=open', f_b: '/__canvas-draft/home' });
  });
});
