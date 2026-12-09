import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TargetProxy } from './proxy.ts';

// The target has to be reachable from a test, so it's on this machine and taken for one that isn't.
vi.mock('./http.ts', async (original) => ({
  ...(await original<typeof import('./http.ts')>()),
  isThisMachine: () => false,
}));

let upstream: http.Server;
let server: http.Server;
let seen: http.IncomingHttpHeaders;
let origin: string;
let url: string;

beforeAll(async () => {
  upstream = http.createServer((req, res) => {
    seen = req.headers;
    res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': ['session=1; Domain=.site.example; Path=/'] });
    res.end(`<html><head></head><body><a href="${origin}/about">About</a></body></html>`);
  });
  await new Promise<void>((resolve) => upstream.listen(0, resolve));
  origin = `http://localhost:${(upstream.address() as AddressInfo).port}`;
  const proxy = new TargetProxy(origin);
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
