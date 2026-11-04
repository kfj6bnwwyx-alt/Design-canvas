import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TargetProxy } from './proxy.ts';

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

async function through(review?: ConstructorParameters<typeof TargetProxy>[3], headers: Record<string, string> = {}) {
  const proxy = new TargetProxy(origin, null, undefined, review);
  const server = http.createServer((req, res) => proxy.web(req, res));
  proxies.push(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const get = () =>
    fetch(`http://localhost:${(server.address() as AddressInfo).port}/`, {
      headers: { accept: 'text/html', ...headers },
    });
  const first = await get();
  return Object.assign(first, { again: get });
}

describe('a proxy reviewing a deployed site', () => {
  it('sends its headers and keeps links in the canvas', async () => {
    const res = await through({ headers: { 'x-vercel-protection-bypass': 'secret' } });
    expect(seen['x-vercel-protection-bypass']).toBe('secret');
    expect(await res.text()).toContain('<a href="/about">');
  });

  it("doesn't send the site what this browser has for localhost", async () => {
    await through({}, { cookie: 'local_app_session=SECRET', authorization: 'Bearer LOCAL' });
    expect(seen.cookie).toBeUndefined();
    expect(seen.authorization).toBeUndefined();
  });

  it("keeps the site's cookies itself, away from localhost's, and sends them back", async () => {
    const res = await through({}, { cookie: 'local_app_session=SECRET' });
    expect(res.headers.getSetCookie()).toEqual([]);
    await res.again();
    expect(seen.cookie).toBe('session=1; other=2');
  });

  it('refuses another site, which would otherwise be using the cookies it keeps', async () => {
    await expect(through({}, { 'sec-fetch-site': 'cross-site' })).resolves.toMatchObject({ status: 403 });
  });

  it('leaves all that alone for a dev server', async () => {
    const res = await through();
    expect(seen['x-vercel-protection-bypass']).toBeUndefined();
    expect(res.headers.getSetCookie()[0]).toContain('Domain=.site.example');
    expect(await res.text()).toContain(`<a href="${origin}/about">`);
  });
});

describe('a websocket to a site whose cookies the proxy keeps', () => {
  let upgraded: http.IncomingHttpHeaders | null;
  let proxyPort: number;

  beforeAll(async () => {
    upstream.on('upgrade', (req, socket) => {
      upgraded = req.headers;
      socket.end('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: upgrade\r\n\r\n');
    });
    const proxy = new TargetProxy(origin, null, undefined, {});
    const server = http.createServer((req, res) => proxy.web(req, res));
    server.on('upgrade', (req, socket, head) => proxy.upgrade(req, socket, head));
    proxies.push(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    proxyPort = (server.address() as AddressInfo).port;
    await fetch(`http://localhost:${proxyPort}/`, { headers: { accept: 'text/html' } });
  });

  /** What comes back for an upgrade with this Origin, or none. */
  const open = (from?: string) =>
    new Promise<string>((resolve, reject) => {
      upgraded = null;
      const socket = net.connect(proxyPort, 'localhost');
      let answer = '';
      socket.on('data', (d) => {
        answer += d;
      });
      socket.on('close', () => resolve(answer));
      socket.on('error', reject);
      const origin = from ? `origin: ${from}\r\n` : '';
      socket.write(
        `GET /socket HTTP/1.1\r\nhost: localhost:${proxyPort}\r\nconnection: upgrade\r\nupgrade: websocket\r\n${origin}\r\n`,
      );
    });

  it.each(['https://evil.example', 'null', 'http://localhost:1'])(
    "refuses one from %s, which would be using the site's cookies",
    async (from) => {
      expect(await open(from)).toContain('403');
      expect(upgraded).toBeNull();
    },
  );

  it("lets the site's own page open one, with the cookies it was given", async () => {
    expect(await open(`http://localhost:${proxyPort}`)).toContain('101');
    expect(upgraded?.cookie).toBe('session=1; other=2');
  });

  it('leaves a program on this machine alone, since no browser is lending anything', async () => {
    expect(await open()).toContain('101');
  });
});
