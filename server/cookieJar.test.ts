import { describe, expect, it } from 'vitest';
import { CookieJar } from './cookieJar.ts';

describe('CookieJar', () => {
  it('starts with nothing to send', () => {
    expect(new CookieJar().header()).toBeUndefined();
  });

  it('keeps the name and value, without the attributes', () => {
    const jar = new CookieJar();
    jar.take(['a=1; Path=/; Secure; HttpOnly', 'b=x=y; Domain=.site.example']);
    expect(jar.header()).toBe('a=1; b=x=y');
  });

  it('replaces a cookie it already has', () => {
    const jar = new CookieJar();
    jar.take(['a=1']);
    jar.take(['a=2']);
    expect(jar.header()).toBe('a=2');
  });

  it.each(['a=; Max-Age=0', 'a=x; max-age=-1', 'a=; Expires=Thu, 01 Jan 1970 00:00:00 GMT'])(
    'lets go of it when told %s, which is how a site logs someone out',
    (header) => {
      const jar = new CookieJar();
      jar.take(['a=1']);
      jar.take([header]);
      expect(jar.header()).toBeUndefined();
    },
  );

  it('keeps one that expires later', () => {
    const jar = new CookieJar();
    jar.take(['a=1; Max-Age=60; Expires=Fri, 01 Jan 2100 00:00:00 GMT']);
    expect(jar.header()).toBe('a=1');
  });

  it("ignores what isn't a cookie", () => {
    const jar = new CookieJar();
    jar.take(['', '=1', 'nothing']);
    expect(jar.header()).toBeUndefined();
  });
});
