import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TargetProxy } from './proxy.ts';
import { BLOCKED_HEADER, type BlockedRequest, underPrefix } from './safe.ts';

describe('underPrefix', () => {
  it.each([
    '/api/search/../delete',
    '/api/search/..%2fdelete',
    '/api/search/%2e%2e/delete',
    '/api/search/%252e%252e/x',
    '/api/search/..\\x',
    '/api/search/%zz',
  ])("doesn't count %s, which could reach somewhere else", (path) => {
    expect(underPrefix(path, ['/api/search'])).toBe(false);
  });

  it('matches on path segment boundaries, ignoring the query', () => {
    expect(underPrefix('/api/search', ['/api/search'])).toBe(true);
    expect(underPrefix('/api/search/users?q=a', ['/api/search'])).toBe(true);
    expect(underPrefix('/api/search?q=a', ['/api/search/'])).toBe(true);
    expect(underPrefix('/api/searchall', ['/api/search'])).toBe(false);
    expect(underPrefix('/api', ['/api/search'])).toBe(false);
    expect(underPrefix('/anything', [])).toBe(false);
  });
});

// A stand-in dev server that records every request and upgrade that reaches it.
const reached: string[] = [];
let upstream: http.Server;
let proxyServer: http.Server;
let proxyUrl: string;
const blocked: BlockedRequest[] = [];

const listen = (server: http.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );

beforeAll(async () => {
  upstream = http.createServer((req, res) => {
    reached.push(`${req.method} ${req.url}`);
    req.resume();
    req.on('end', () => res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'));
  });
  upstream.on('upgrade', (req, socket) => {
    reached.push(`upgrade ${req.url}`);
    socket.end('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
  });
  const origin = `http://127.0.0.1:${await listen(upstream)}`;
  const proxy = new TargetProxy(origin, {
    allow: ['/api/search'],
    onBlocked: (b) => blocked.push(b),
    hmrPath: async () => '/shop/live',
  });
  proxyServer = http.createServer((req, res) => proxy.web(req, res));
  proxyServer.on('upgrade', (req, socket, head) => proxy.upgrade(req, socket, head));
  proxyUrl = `http://127.0.0.1:${await listen(proxyServer)}`;
});

afterAll(() => {
  proxyServer.close();
  upstream.close();
});

beforeEach(() => {
  reached.length = 0;
  blocked.length = 0;
});

/** Attempt a websocket upgrade; resolves with the status the proxy answered. */
function upgrade(path: string, headers: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request(`${proxyUrl}${path}`, {
      headers: { connection: 'Upgrade', upgrade: 'websocket', ...headers },
    });
    req.on('upgrade', (res, socket: Duplex) => {
      socket.destroy();
      resolve(res.statusCode ?? 0);
    });
    req.on('response', (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end();
  });
}

describe('TargetProxy in safe mode', () => {
  it('lets reads through', async () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      expect((await fetch(`${proxyUrl}/api/orders`, { method })).status).toBe(200);
    }
    expect(reached).toEqual(['GET /api/orders', 'HEAD /api/orders', 'OPTIONS /api/orders']);
    expect(blocked).toEqual([]);
  });

  it('refuses writes without forwarding them, and reports each one', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await fetch(`${proxyUrl}/api/orders/7?x=1`, { method, body: method === 'DELETE' ? undefined : '{}' });
      expect(res.status).toBe(403);
      expect(res.headers.get(BLOCKED_HEADER)).toBe('blocked');
      expect(await res.json()).toMatchObject({ request: `${method} /api/orders/7?x=1` });
    }
    expect(reached).toEqual([]);
    expect(blocked.map((b) => `${b.kind} ${b.method} ${b.path}`)).toEqual([
      'http POST /api/orders/7?x=1',
      'http PUT /api/orders/7?x=1',
      'http PATCH /api/orders/7?x=1',
      'http DELETE /api/orders/7?x=1',
    ]);
  });

  it('lets writes under an allowed path through', async () => {
    const res = await fetch(`${proxyUrl}/api/search?q=a`, { method: 'POST', body: '{"q":"a"}' });
    expect(res.status).toBe(200);
    expect(reached).toEqual(['POST /api/search?q=a']);
  });

  it('keeps HMR websockets working and refuses the app’s own', async () => {
    expect(await upgrade('/', { 'sec-websocket-protocol': 'vite-hmr' })).toBe(101);
    expect(await upgrade('/ws')).toBe(101);
    expect(await upgrade('/_next/webpack-hmr')).toBe(101);
    expect(await upgrade('/socket')).toBe(403);
    // HMR paths match exactly: an app socket under /ws is the app's.
    expect(await upgrade('/ws/chat')).toBe(403);
    // A page can ask for any protocol, so saying Vite's doesn't get it anywhere else.
    expect(await upgrade('/ws/chat', { 'sec-websocket-protocol': 'vite-hmr' })).toBe(403);
    expect(reached).toEqual(['upgrade /', 'upgrade /ws', 'upgrade /_next/webpack-hmr']);
    expect(blocked.map((b) => b.path)).toEqual(['/socket', '/ws/chat', '/ws/chat']);
  });

  it('lets Vite’s socket through at the one address the project’s config gives, and nothing near it', async () => {
    const vite = { 'sec-websocket-protocol': 'vite-hmr' };
    expect(await upgrade('/shop/live?token=abc', vite)).toBe(101);
    for (const path of ['/shop/live/chat', '/shop/', '/live']) {
      expect(await upgrade(path, vite), path).toBe(403);
    }
    // Not the app's own socket there either: only Vite's client asks for its protocol.
    expect(await upgrade('/shop/live')).toBe(403);
    expect(reached).toEqual(['upgrade /shop/live?token=abc']);
  });
});
