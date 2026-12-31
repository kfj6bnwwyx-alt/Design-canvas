import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { editPagesFor, NO_ROUTES } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { madeOn, notOnSiblings, pagesNamed, routeOfScreen, routeSwitch } from './routeSay.ts';

const pages = editPagesFor({ paths: [], patterns: ['/orders/:id'] });
const frame = (id: string, path: string, variant?: FrameModel['variant']): FrameModel => ({
  id,
  path,
  device: 'Laptop',
  x: 0,
  y: 0,
  ...(variant && { variant }),
});
const edit = (page: string, group = '') =>
  ({ elementId: 'e1', group, edit: { element: { page } } }) as unknown as TrackedEdit;

describe('what a row says of a route', () => {
  it('names the route and the address the edit was made on', () => {
    expect(madeOn(edit('/orders/1'), pages)).toBe('Route /orders/:id · made on /orders/1');
    expect(madeOn(edit('/about'), pages)).toBeNull();
    expect(madeOn(edit('/orders/1'), NO_ROUTES)).toBeNull();
  });

  it("names the other addresses that have no such element, and never the edit's own", () => {
    const frames = [frame('a', '/orders/1'), frame('b', '/orders/2'), frame('c', '/orders/3'), frame('d', '/orders/4')];
    const lost = new Set(['e1']);
    const status = { connected: { a: true, b: true, c: true }, detached: { a: lost, b: lost, d: lost } };
    expect(notOnSiblings(edit('/orders/1'), frames, pages, status)).toBe('Not on /orders/2: no element like it there.');
    const more = { connected: { b: true, c: true }, detached: { b: lost, c: lost } };
    expect(notOnSiblings(edit('/orders/1'), frames, pages, more)).toBe(
      'Not on /orders/2 or /orders/3: no element like it there.',
    );
    expect(notOnSiblings(edit('/orders/1'), frames, NO_ROUTES, more)).toBeNull();
    expect(notOnSiblings(edit('/orders/1', 'v'), frames, pages, more)).toBeNull();
  });

  it('names a few pages and counts the rest, each once', () => {
    expect(pagesNamed(['/a', '/a'], 'and')).toBe('/a');
    expect(pagesNamed(['/a', '/b', '/c'], 'and')).toBe('/a, /b and /c');
    expect(pagesNamed(['/a', '/b', '/c', '/d', '/e'], 'or')).toBe('/a, /b, /c or 2 more');
  });
});

describe('what the screen panel says', () => {
  const [a, b, c] = [frame('a', '/orders/1'), frame('b', '/orders/2'), frame('c', '/orders/1')];
  const v = frame('v', '/orders/2', { name: 'V', of: 'a' });

  it('counts the other screens that share its edits: not itself, a variant or another page', () => {
    expect(routeOfScreen(a, [a, b], pages)).toBe('Route /orders/:id · edits are shared with 1 other screen');
    expect(routeOfScreen(a, [a, b, c, v, frame('x', '/about')], pages)).toBe(
      'Route /orders/:id · edits are shared with 2 other screens',
    );
    expect(routeOfScreen(a, [a], pages)).toBe('Route /orders/:id');
    expect(routeOfScreen(v, [a, b, v], pages)).toBe('Route /orders/:id');
  });

  it('has a switch where edits are shared or kept apart, and none off a route or for a variant', () => {
    const apart = editPagesFor({ paths: [], patterns: ['/orders/:id'], apart: ['/orders/:id'] });
    expect(routeSwitch(a, pages)).toEqual({ route: '/orders/:id', shared: true });
    expect(routeSwitch(a, apart)).toEqual({ route: '/orders/:id', shared: false });
    expect(routeOfScreen(a, [a, b], apart)).toBe('Route /orders/:id · each page has its own edits');
    expect(routeOfScreen(v, [a, v], apart)).toBe('Route /orders/:id');
    expect([routeSwitch(v, pages), routeSwitch(v, apart), routeSwitch(frame('x', '/about'), pages)]).toEqual([
      null,
      null,
      null,
    ]);
    expect(madeOn(edit('/orders/1'), apart)).toBeNull();
  });

  it('says nothing off a route, or where none was read', () => {
    expect(routeOfScreen(frame('x', '/about'), [a, b], pages)).toBeNull();
    expect(routeOfScreen(a, [a, b], NO_ROUTES)).toBeNull();
  });
});
