import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TargetProxy } from './proxy.ts';
import { VisitorMark } from './visitor.ts';

// The target has to be reachable from a test, so it's on this machine and taken for one that isn't.
vi.mock('./http.ts', async (original) => ({
  ...(await original<typeof import('./http.ts')>()),
  isThisMachine: () => false,
}));

let upstream: http.Server;
let server: http.Server;
let seen: http.IncomingHttpHeaders;
let proxy: TargetProxy;
let setCookie: string;
let origin: string;
let url: string;

beforeEach(() => {
  setCookie = 'session=1; Domain=.site.example; Path=/';
});

beforeAll(async () => {
  upstream = http.createServer((req, res) => {
    seen = req.headers;
    res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': [setCookie], 'clear-site-data': '"cookies"' });
    res.end(`<html><head></head><body><a href="${origin}/about">About</a></body></html>`);
  });
  await new Promise<void>((resolve) => upstream.listen(0, resolve));
  origin = `http://localhost:${(upstream.address() as AddressInfo).port}`;
  proxy = new TargetProxy(origin);
  server = http.createServer((req, res) => proxy.web(req, res));
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://localhost:${(server.address() as AddressInfo).port}/`;
});

afterAll(() => {
  upstream.close();
  server.close();
});

const get = (headers: Record<string, string> = {}) => fetch(url, { headers: { accept: 'text/html', ...headers } });

describe('a proxy to a site on another machine, not under review', () => {
  it("doesn't send it what this browser has for localhost", async () => {
    await get({
      cookie: 'local_app_session=SECRET',
      authorization: 'Basic bG9jYWw6c2VjcmV0',
      'proxy-authorization': 'Basic bG9jYWw6c2VjcmV0',
    });
    expect(seen.cookie ?? '').not.toContain('SECRET');
    expect(seen.authorization).toBeUndefined();
    expect(seen['proxy-authorization']).toBeUndefined();
  });

  it("sends on a bearer token, which only the site's own script could have added", async () => {
    await get({ authorization: 'Bearer from-its-page' });
    expect(seen.authorization).toBe('Bearer from-its-page');
  });

  it('keeps the cookies it gives out, and sends them back so a sign-in still works', async () => {
    const res = await get({ cookie: 'local_app_session=SECRET' });
    expect(res.headers.getSetCookie()).toEqual([]);
    await get();
    expect(seen.cookie).toBe('session=1');
  });

  it('refuses another site, which would otherwise be using those cookies', async () => {
    expect((await get({ 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it('holds none of its frames: no early script, as it isn’t the person’s own app', async () => {
    const page = await (await get()).text();
    expect(page).toContain('/__canvas/inspector.js');
    expect(page).not.toContain('early.js');
  });

  it("isn't a review: its links stay as they are", async () => {
    expect(await (await get()).text()).toContain(`<a href="${origin}/about">`);
  });
});

describe('the browser that takes the canvas’s own pictures', () => {
  const visiting = (headers: Record<string, string> = {}) => {
    const { name, value } = proxy.visitor.cookie;
    return get({ cookie: `a=1; ${name}=${value}`, ...headers });
  };

  it('is a visitor: the site hears neither the person’s cookies nor the mark', async () => {
    await get();
    await get();
    expect(seen.cookie).toBe('session=1');
    await visiting();
    expect(seen.cookie).toBeUndefined();
    expect(JSON.stringify(seen)).not.toContain(proxy.visitor.cookie.value);
  });

  it('leaves the person signed in, whatever cookies a visitor is given', async () => {
    await get();
    setCookie = 'session=visitor; Path=/';
    const res = await visiting();
    expect(res.headers.getSetCookie()).toEqual([]);
    setCookie = 'other=1; Path=/';
    await get();
    await get();
    expect(seen.cookie).toContain('session=1');
  });

  it('keeps its mark when the site asks for cookies to be cleared', async () => {
    expect((await visiting()).headers.get('clear-site-data')).toBeNull();
    expect((await get()).headers.get('clear-site-data')).toBe('"cookies"');
  });

  it('is nobody without the value, which no other canvas has', async () => {
    await get();
    await get({ cookie: `${proxy.visitor.cookie.name}=guess` });
    expect(seen.cookie).toContain('session=1');
    expect(new VisitorMark().cookie.value).not.toBe(proxy.visitor.cookie.value);
  });

  it('sends a review’s own headers all the same, or a protected preview would be a picture of its lock', async () => {
    const reviewed = new TargetProxy(origin, null, undefined, { headers: { 'x-bypass': 'secret' } });
    const lent = http.createServer((req, res) => reviewed.web(req, res));
    await new Promise<void>((resolve) => lent.listen(0, resolve));
    const at = `http://localhost:${(lent.address() as AddressInfo).port}/`;
    const { name, value } = reviewed.visitor.cookie;
    await fetch(at);
    await fetch(at, { headers: { cookie: `${name}=${value}` } });
    lent.close();
    expect(seen['x-bypass']).toBe('secret');
    expect(seen.cookie).toBeUndefined();
  });
});
