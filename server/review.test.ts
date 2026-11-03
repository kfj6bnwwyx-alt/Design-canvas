import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TargetProxy, withoutCookieDomain } from './proxy.ts';

let upstream: http.Server;
let origin: string;
let seen: http.IncomingHttpHeaders;
const proxies: http.Server[] = [];

beforeAll(async () => {
  upstream = http.createServer((req, res) => {
    seen = req.headers;
    res.writeHead(200, {
      'content-type': 'text/html',
      'set-cookie': ['session=1; Domain=.site.example; Path=/; Secure', 'other=2; Path=/'],
    });
    res.end(`<html><head></head><body><a href="${origin}/about">About</a></body></html>`);
  });
  await new Promise<void>((resolve) => upstream.listen(0, resolve));
  origin = `http://localhost:${(upstream.address() as AddressInfo).port}`;
});

afterAll(() => {
  upstream.close();
  for (const p of proxies) p.close();
});

async function through(review?: ConstructorParameters<typeof TargetProxy>[3]) {
  const proxy = new TargetProxy(origin, null, undefined, review);
  const server = http.createServer((req, res) => proxy.web(req, res));
  proxies.push(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return fetch(`http://localhost:${(server.address() as AddressInfo).port}/`, {
    headers: { accept: 'text/html' },
  });
}

describe('withoutCookieDomain', () => {
  it('drops only the domain', () => {
    expect(withoutCookieDomain('a=1; Domain=x.example; Path=/; HttpOnly')).toBe('a=1; Path=/; HttpOnly');
    expect(withoutCookieDomain('a=1; Path=/')).toBe('a=1; Path=/');
  });
});

describe('a proxy reviewing a deployed site', () => {
  it('sends its headers, keeps cookies and keeps links in the canvas', async () => {
    const res = await through({ headers: { 'x-vercel-protection-bypass': 'secret' } });
    expect(seen['x-vercel-protection-bypass']).toBe('secret');
    expect(res.headers.getSetCookie()).toEqual(['session=1; Path=/; Secure', 'other=2; Path=/']);
    expect(await res.text()).toContain('<a href="/about">');
  });

  it('leaves all that alone for a dev server', async () => {
    const res = await through();
    expect(seen['x-vercel-protection-bypass']).toBeUndefined();
    expect(res.headers.getSetCookie()[0]).toContain('Domain=.site.example');
    expect(await res.text()).toContain(`<a href="${origin}/about">`);
  });
});
