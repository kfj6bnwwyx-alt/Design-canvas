import { describe, expect, it } from 'vitest';
import {
  apartAt,
  isRoutePattern,
  type KnownRoutes,
  NONE_READ,
  parseRoutes,
  patternBetween,
  routeAt,
  sameRoute,
} from './routePatterns.ts';

const known = (patterns: string[], paths: string[] = []): KnownRoutes => ({ patterns, paths });
const routeOf = (k: KnownRoutes, address: string) => routeAt(k, address)?.route ?? null;

describe('isRoutePattern', () => {
  it('takes whole-segment params, any number, on a path or a hash route', () => {
    for (const p of ['/orders/:id', '/:lang/docs/:slug', '/#/orders/:id', '/:order-id'])
      expect(isRoutePattern(p), p).toBe(true);
  });

  it('refuses a splat, an optional or a mixed segment, a regex, a static path and anything off the app', () => {
    for (const p of [
      '/orders/*',
      '/orders/:id?',
      '/orders/post-:id',
      '/orders/:id(\\d+)',
      '/orders/[id]',
      '/orders',
      '//evil.example/:id',
      'orders/:id',
      '/orders/:id/',
      '/orders/:id#/x',
      `/${'a'.repeat(200)}/:id`,
      7,
    ])
      expect(isRoutePattern(p), String(p)).toBe(false);
  });
});

describe('the route of an address', () => {
  it('is the param route it matches, however many params it has', () => {
    const k = known(['/shops/:shop/orders/:id', '/orders/:id']);
    expect(routeOf(k, '/orders/1')).toBe('/orders/:id');
    expect(routeOf(k, '/shops/a/orders/2')).toBe('/shops/:shop/orders/:id');
    expect(routeOf(k, '/orders')).toBeNull();
    expect(routeOf(k, '/orders/1/items')).toBeNull();
    expect(routeOf(k, '/orders/')).toBeNull();
  });

  it('is none for an address the routes name as it is', () => {
    const k = known(['/orders/:id'], ['/orders/new']);
    expect(routeOf(k, '/orders/new')).toBeNull();
    expect(routeOf(k, '/orders/new/')).toBeNull();
    expect(sameRoute(k, '/orders/new', '/orders/1')).toBe(false);
  });

  it('is the one with the most static segments when several match, then the first read', () => {
    const k = parseRoutes({ read: true, paths: [], patterns: ['/:a/:b', '/orders/:id', '/:kind/list', '/:x/:y'] });
    expect(routeOf(k, '/orders/1')).toBe('/orders/:id');
    expect(routeOf(k, '/orders/list')).toBe('/orders/:id');
    expect(routeOf(k, '/shoes/1')).toBe('/:a/:b');
  });
});

describe('a route kept apart', () => {
  const k = { ...known(['/orders/:id', '/:a/:b'], ['/orders/new']), apart: ['/orders/:id'] };

  it('has every address as a page of its own, and none falls to the next pattern', () => {
    expect(sameRoute(k, '/orders/1', '/orders/2')).toBe(false);
    expect(sameRoute(k, '/orders/1', '/orders/1#a')).toBe(true);
    expect(routeOf(k, '/orders/1')).toBeNull();
    expect(sameRoute(k, '/shoes/1', '/shoes/2')).toBe(true);
  });

  it('is named, for the switch to say so; a page of its own is on none', () => {
    expect(apartAt(k, '/orders/1')).toBe('/orders/:id');
    expect(apartAt(k, '/orders/new')).toBeNull();
    expect(apartAt(k, '/shoes/1')).toBeNull();
  });
});

describe('patternBetween', () => {
  it('is the route two addresses would share, the segment they differ in as its param', () => {
    expect(patternBetween('/orders/1', '/orders/2')).toBe('/orders/:id');
    expect(patternBetween('/orders/1/items?tab=a', '/orders/2/items/?tab=a')).toBe('/orders/:id/items');
    expect(patternBetween('/#/orders/1', '/#/orders/2')).toBe('/#/orders/:id');
  });

  it('is none where they differ in more than that, or where nothing in the path is the same', () => {
    for (const [a, b] of [
      ['/orders/1', '/orders/1'],
      ['/orders/1', '/orders/1#total'],
      ['/orders/1', '/orders'],
      ['/orders/1', '/shoes/2'],
      ['/about', '/pricing'],
      ['/', '/about'],
      ['/orders/1?tab=a', '/orders/2?tab=b'],
      ['/#/orders/1', '/orders/2'],
      ['/a#/orders/1', '/b#/orders/2'],
      ['/orders/', '/orders/2'],
      ['/or$ders/1', '/or$ders/2'],
    ])
      expect(patternBetween(a, b), `${a} ${b}`).toBeNull();
  });
});

describe('sameRoute', () => {
  const k = known(['/orders/:id']);

  it('makes two addresses of a param route one page, a trailing slash and a plain hash aside', () => {
    expect(sameRoute(k, '/orders/1', '/orders/2')).toBe(true);
    expect(sameRoute(k, '/orders/1/', '/orders/2')).toBe(true);
    expect(sameRoute(k, '/orders/1#total', '/orders/2')).toBe(true);
  });

  it('keeps the query as written', () => {
    expect(sameRoute(k, '/orders/1?tab=a', '/orders/2?tab=a')).toBe(true);
    expect(sameRoute(k, '/orders/1?tab=a', '/orders/2?tab=b')).toBe(false);
    expect(sameRoute(k, '/orders/1?tab=a', '/orders/2')).toBe(false);
  });

  it("matches a hash router's route on the part after the hash", () => {
    const h = known(['/#/orders/:id'], ['/#/orders/new']);
    expect(sameRoute(h, '/#/orders/1', '/#/orders/2')).toBe(true);
    expect(sameRoute(h, '/#!/orders/1', '/#!/orders/2')).toBe(true);
    expect(sameRoute(h, '/#/orders/1?a=1', '/#/orders/2?a=2')).toBe(false);
    expect(sameRoute(h, '/#/orders/1', '/#/orders/new')).toBe(false);
    expect(sameRoute(h, '/a#/orders/1', '/b#/orders/2')).toBe(false);
    expect(sameRoute(h, '/orders/1', '/orders/2')).toBe(false);
  });

  it('is only the same page where no route was read, whatever the addresses look like', () => {
    expect(sameRoute(NONE_READ, '/orders/1', '/orders/2')).toBe(false);
    expect(sameRoute(NONE_READ, '/orders/1#a', '/orders/1')).toBe(true);
    expect(sameRoute(NONE_READ, '/orders/1/', '/orders/1')).toBe(false);
  });
});

describe('parseRoutes', () => {
  it('takes nothing from routes that were not read, or from what is no answer', () => {
    expect(parseRoutes({ read: false, paths: ['/a'], patterns: ['/orders/:id'] })).toEqual(NONE_READ);
    for (const body of [null, 'x', {}, { read: true }, { read: true, paths: [], patterns: 'x' }])
      expect(parseRoutes(body)).toEqual(NONE_READ);
  });

  it('drops what is no pattern or no path, and keeps to its limits', () => {
    const many = Array.from({ length: 150 }, (_, i) => `/r${i}/:id`);
    const got = parseRoutes({ read: true, paths: ['/a', '//x', 3], patterns: ['/orders/*', 5, ...many] });
    expect(got.paths).toEqual(['/a']);
    expect(got.patterns).toHaveLength(100);
    expect(got.patterns).not.toContain('/orders/*');
    // More static pages than are read: one of them could be the address, so nothing is grouped.
    expect(parseRoutes({ read: true, paths: Array(301).fill('/a'), patterns: many })).toEqual(NONE_READ);
  });
});
