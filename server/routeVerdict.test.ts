import { describe, expect, it } from 'vitest';
import { closeRoutes, judgeRoute, routeKey, whyNotRoute } from './routeVerdict.ts';

const read = (paths: string[], dynamic = false) => ({ paths, dynamic, read: true });

describe('routeKey', () => {
  it('leaves out the query, the slash at the end and a plain hash, but not a hash route', () => {
    expect(routeKey('/orders/?a=1')).toBe('/orders');
    expect(routeKey('/orders#top')).toBe('/orders');
    expect(routeKey('/')).toBe('/');
    expect(routeKey('/#/orders')).toBe('/#/orders');
    expect(routeKey('/#/orders?x=1')).toBe('/#/orders');
  });
});

describe('judgeRoute', () => {
  it('knows a page the routes name, however it is written', () => {
    expect(judgeRoute('/orders/', read(['/', '/orders']))).toEqual({ kind: 'known' });
    expect(judgeRoute('/', read(['/']))).toEqual({ kind: 'known' });
  });

  it('says nothing when the routes could not be read, even if one matches nothing', () => {
    expect(judgeRoute('/x', { paths: [], dynamic: false, read: false })).toEqual({ kind: 'unread' });
  });

  it('lets a page through that a param route could match', () => {
    expect(judgeRoute('/orders/7', read(['/orders'], true))).toEqual({ kind: 'maybe' });
  });

  it('says a page is missing when the routes were read and it is not there, naming the close ones', () => {
    expect(judgeRoute('/order', read(['/', '/orders', '/about']))).toEqual({ kind: 'missing', near: ['/orders'] });
  });

  it('always knows the root, and a page a screen of the board shows, whatever the routes say', () => {
    expect(judgeRoute('/', read(['/orders']))).toEqual({ kind: 'known' });
    expect(judgeRoute('/account/', read(['/orders']), ['/', '/account'])).toEqual({ kind: 'known' });
    expect(judgeRoute('/account', read(['/orders']), ['/other'])).toEqual({ kind: 'missing', near: [] });
  });

  it('still knows a page the routes name when they also have a param', () => {
    expect(judgeRoute('/orders', read(['/orders'], true))).toEqual({ kind: 'known' });
  });
});

describe('closeRoutes', () => {
  it('names the pages a few letters off or ending the same way, nearest first, a few at most', () => {
    const paths = ['/about', '/blog/pricing', '/pricing', '/prices', '/pricing-old', '/x', '/y', '/zzz/zz'];
    expect(closeRoutes('/pricng', paths)).toEqual(['/pricing', '/prices']);
    expect(closeRoutes('/shop/pricing', paths)).toEqual(['/blog/pricing', '/pricing']);
    expect(closeRoutes('/zzzzzzzzzz', ['/a'])).toEqual([]);
  });
});

describe('whyNotRoute', () => {
  it('says what was checked, what is close, that the draft stays, and how to force it', () => {
    const why = whyNotRoute('/order', ['/orders']);
    expect(why).toContain('/order');
    expect(why).toContain('Close: /orders.');
    expect(why).toContain('left as it is');
    expect(why).toContain('force: true');
    expect(whyNotRoute('/order', [])).not.toContain('Close');
    expect(why).not.toContain('sitemap');
  });
});
