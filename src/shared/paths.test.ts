import { describe, expect, it } from 'vitest';
import { isHashRoute, isPath, pageKey, samePage } from './paths.ts';

describe('samePage', () => {
  it('ignores the hash but not the query', () => {
    expect(samePage('/orders#top', '/orders')).toBe(true);
    expect(samePage('/orders?page=2', '/orders')).toBe(false);
  });

  it('tells hash routes apart but not an anchor on the same page', () => {
    expect(samePage('/#/orders', '/#/settings')).toBe(false);
    expect(samePage('/#!/orders', '/#!/settings')).toBe(false);
    expect(samePage('/#/orders', '/#/orders')).toBe(true);
    expect(samePage('/#/orders', '/')).toBe(false);
    expect(samePage('/#pricing', '/#faq')).toBe(true);
    expect(samePage('/#pricing', '/')).toBe(true);
  });

  it('keeps a route hash in the page key and drops an anchor', () => {
    expect(pageKey('/a?x=1#/b')).toBe('/a?x=1#/b');
    expect(pageKey('/a#top')).toBe('/a');
    expect(isHashRoute('/a#/b')).toBe(true);
    expect(isHashRoute('/a#b/c')).toBe(false);
  });
});

describe('isPath', () => {
  it('takes paths on the app', () => {
    expect(isPath('/')).toBe(true);
    expect(isPath('/orders?id=1#top')).toBe(true);
  });

  it.each(['//evil.com/x', '/\\evil.com/?d=secret', '/\t/evil.com', 'http://evil.com', 'orders', ''])(
    'refuses %j, which would leave it',
    (path) => {
      expect(isPath(path)).toBe(false);
    },
  );

  it('refuses what is not a string or is far too long', () => {
    expect(isPath(1)).toBe(false);
    expect(isPath(`/${'a'.repeat(2048)}`)).toBe(false);
  });
});
