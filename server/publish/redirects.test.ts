import { describe, expect, it } from 'vitest';
import { type Ask, follow, landing, landingFor, MAX_HOPS, sameSite } from './redirects.ts';

/** A site that answers each address with a redirect or a page. */
const site =
  (routes: Record<string, string | null>): Ask =>
  async (url) => {
    const to = routes[url];
    if (to === undefined) throw new Error(`no route for ${url}`);
    return to === null
      ? { status: 200, headers: new Headers() }
      : { status: 301, headers: new Headers({ location: to }) };
  };

const run = async (start: string, routes: Record<string, string | null>) => {
  const followed = await follow(start, site(routes));
  return { followed, landing: landing(start, followed) };
};

describe('sameSite', () => {
  it('takes the same host, its www variant either way, and its subdomains', () => {
    expect(sameSite('example.com', 'www.example.com')).toBe(true);
    expect(sameSite('www.example.com', 'example.com')).toBe(true);
    expect(sameSite('example.com', 'app.example.com')).toBe(true);
    expect(sameSite('www.example.com', 'app.example.com')).toBe(true);
    expect(sameSite('Example.com', 'example.COM')).toBe(true);
  });
  it('takes no other host, nor one that only ends the same', () => {
    expect(sameSite('example.com', 'login.other.com')).toBe(false);
    expect(sameSite('example.com', 'badexample.com')).toBe(false);
    expect(sameSite('app.example.com', 'example.com')).toBe(false);
  });
});

describe('following a page’s redirects', () => {
  it('ends at the same address for a page that doesn’t redirect', async () => {
    const r = await run('https://example.com/a', { 'https://example.com/a': null });
    expect(r.landing).toBeNull();
  });

  it('records the address the apex sends the page to, with its path and query', async () => {
    const r = await run('https://example.com/pricing', {
      'https://example.com/pricing': 'https://www.example.com/pricing/?x=1#top',
      'https://www.example.com/pricing/?x=1': null,
    });
    expect(r.landing).toEqual({ url: 'https://www.example.com/pricing/?x=1' });
  });

  it('follows a relative redirect, and at most five hops', async () => {
    const routes: Record<string, string | null> = {};
    for (let i = 0; i <= MAX_HOPS; i++) routes[`https://example.com/h${i}`] = `/h${i + 1}`;
    routes[`https://example.com/h${MAX_HOPS + 1}`] = null;
    const r = await run('https://example.com/h0', routes);
    expect(r.followed.refused).toMatch(/more than 5 times/);
    expect(r.landing).toEqual({ kept: expect.stringMatching(/more than 5 times/) });
    const five: Record<string, string | null> = {};
    for (let i = 0; i < MAX_HOPS; i++) five[`https://example.com/h${i}`] = `/h${i + 1}`;
    five[`https://example.com/h${MAX_HOPS}`] = null;
    expect((await run('https://example.com/h0', five)).landing).toEqual({ url: `https://example.com/h${MAX_HOPS}` });
  });

  it('keeps the first address for a login page on another host, and says where it went', async () => {
    const r = await run('https://example.com/', {
      'https://example.com/': 'https://login.other.com/sso',
      'https://login.other.com/sso': null,
    });
    expect(r.landing).toEqual({ kept: expect.stringContaining('login.other.com') });
  });

  it('refuses a redirect to a loopback or private address, or out of http and https', async () => {
    for (const to of ['http://127.0.0.1:9000/', 'http://localhost/', 'http://10.0.0.5/x', 'http://[::1]/']) {
      const r = await run('https://example.com/', { 'https://example.com/': to });
      expect(r.landing, to).toEqual({ kept: expect.stringContaining('this machine') });
      expect(r.followed.reached).toBe('https://example.com/');
    }
    const odd = await run('https://example.com/', { 'https://example.com/': 'javascript:alert(1)' });
    expect(odd.landing).toEqual({ kept: expect.stringContaining('isn’t a web page') });
    const file = await run('https://example.com/', { 'https://example.com/': 'file:///etc/passwd' });
    expect(file.landing).toEqual({ kept: expect.stringContaining('isn’t a web page') });
  });

  it('keeps the first address when the page ends with a password in its address', () => {
    expect(landingFor('https://example.com/', 'https://u:p@www.example.com/')).toEqual({
      kept: expect.stringContaining('password'),
    });
  });

  it('says nothing when a request fails or is too slow: the framing check reports that', async () => {
    const r = await run('https://example.com/', {});
    expect(r.followed.failed).toMatch(/no route/);
    expect(r.landing).toBeNull();
  });

  it('gives up after its time', async () => {
    const slow: Ask = (_url, signal) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('timed out'))));
    const followed = await follow('https://example.com/', slow, 20);
    expect(followed.failed).toBe('timed out');
  });
});
