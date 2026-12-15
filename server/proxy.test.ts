import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TargetProxy } from './proxy.ts';
import { MAX_PAGE } from './streamPage.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

const PAGE = '<!doctype html><html><head><title>t</title></head><body>hi</body></html>';

let upstream: http.Server;
let proxyServer: http.Server;
let proxyUrl: string;
let upstreamOrigin: string;
let streamClosed: Promise<void>;

/** A stand-in dev server covering the cases the proxy must handle. */
function startUpstream() {
  const server = http.createServer((req, res) => {
    switch (req.url) {
      case '/page':
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'x-frame-options': 'DENY',
          'content-security-policy': "default-src 'self'",
        });
        return res.end(PAGE);
      case '/gzip':
        res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
        return res.end(zlib.gzipSync(PAGE));
      case '/redirect':
        res.writeHead(302, { location: `${upstreamOrigin}/page` });
        return res.end();
      case '/headers':
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ host: req.headers.host, origin: req.headers.origin }));
      case '/stream':
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(': open\n\n');
        streamClosed = new Promise((resolve) => req.once('close', () => resolve()));
        return;
      case '/dies':
        res.writeHead(200, { 'content-type': 'text/plain', 'content-length': '100' });
        res.write('part');
        setTimeout(() => res.destroy(), 20);
        return;
      case '/binary':
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        return res.end(Buffer.from([0, 1, 2, 255]));
      default:
        res.writeHead(404).end();
    }
  });
  // A raw upgrade that echoes, standing in for an HMR websocket.
  server.on('upgrade', (_req, socket) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: canvas-test\r\nConnection: Upgrade\r\n\r\n');
    socket.write('hello');
    socket.on('data', (d) => socket.write(`echo:${d}`));
  });
  return server;
}

const listen = (server: http.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );

beforeAll(async () => {
  upstream = startUpstream();
  upstreamOrigin = `http://127.0.0.1:${await listen(upstream)}`;
  const proxy = new TargetProxy(upstreamOrigin);
  proxyServer = http.createServer((req, res) => proxy.web(req, res));
  proxyServer.on('upgrade', (req, socket, head) => proxy.upgrade(req, socket, head));
  proxyUrl = `http://127.0.0.1:${await listen(proxyServer)}`;
});

afterAll(() => {
  proxyServer.close();
  upstream.close();
});

const document = { 'sec-fetch-dest': 'document', accept: 'text/html' };

/** A server that answers everything with these exact bytes, as nothing well-behaved would. */
async function answering(raw: string) {
  const server = net.createServer((socket) => {
    socket.once('data', () => socket.end(raw, 'latin1'));
    socket.on('error', () => {});
  });
  const origin = `http://127.0.0.1:${await listen(server as unknown as http.Server)}`;
  const proxy = new TargetProxy(origin);
  const front = http.createServer((req, res) => proxy.web(req, res));
  const url = `http://127.0.0.1:${await listen(front)}`;
  return {
    url,
    close: () => {
      server.close();
      front.close();
    },
  };
}

describe('a target that answers badly', () => {
  it.each(['099 x', '000 x', '100 Continue'])('turns status %s into a bad gateway, staying up', async (status) => {
    const { url, close } = await answering(`HTTP/1.1 ${status}\r\nContent-Length: 0\r\n\r\n`);
    const res = await fetch(`${url}/`, { signal: AbortSignal.timeout(2000) }).catch(() => null);
    close();
    expect(res?.status ?? 502).toBe(502);
  });

  it('does the same for a page, whose answer comes later', async () => {
    const raw = 'HTTP/1.1 099 x\r\nContent-Type: text/html\r\nContent-Length: 4\r\n\r\n<p/>';
    const { url, close } = await answering(raw);
    const res = await fetch(`${url}/`, { headers: document, signal: AbortSignal.timeout(2000) });
    close();
    expect(res.status).toBe(502);
  });

  it('breaks the response when it upgrades what nobody asked it to, rather than hanging', async () => {
    const { url, close } = await answering('HTTP/1.1 101 Switching\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n');
    await expect(fetch(`${url}/`, { signal: AbortSignal.timeout(1000) })).rejects.toThrow(/fetch failed|socket/i);
    close();
  });

  it("leaves a page that isn't UTF-8 as it was", async () => {
    const latin1 = Buffer.from('<html><head></head><body>café</body></html>', 'latin1');
    const headers = `HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${latin1.length}\r\n\r\n`;
    const { url, close } = await answering(headers + latin1.toString('latin1'));
    const res = await fetch(`${url}/`, { headers: document });
    const bytes = Buffer.from(await res.arrayBuffer());
    close();
    expect(bytes.includes(Buffer.from('café', 'latin1'))).toBe(true);
  });

  it("doesn't unpack without limit: a bomb breaks off at the bound", async () => {
    const bomb = zlib.gzipSync(Buffer.alloc(65 * 1024 * 1024));
    const upstream = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(bomb);
    });
    const proxy = new TargetProxy(`http://127.0.0.1:${await listen(upstream)}`);
    const front = http.createServer((req, res) => proxy.web(req, res));
    const out = await new Promise<number>((resolve, reject) => {
      listen(front).then((port) => {
        http
          .get({ host: '127.0.0.1', port, headers: document }, (res) => {
            let size = 0;
            res.on('data', (d) => {
              size += d.length;
            });
            res.on('close', () => resolve(res.complete ? -1 : size));
          })
          .on('error', reject);
      });
    });
    upstream.close();
    front.close();
    expect(out).toBeGreaterThan(0);
    expect(out).toBeLessThanOrEqual(MAX_PAGE + 64 * 1024);
  });
});

describe('TargetProxy', () => {
  it('breaks the response when the app dies halfway, rather than leaving it hanging', async () => {
    const res = await fetch(`${proxyUrl}/dies`);
    await expect(res.text()).rejects.toThrow();
  });

  it('closes its side of a stream when the client leaves', async () => {
    const leaving = new AbortController();
    const res = await fetch(`${proxyUrl}/stream`, { signal: leaving.signal });
    expect(res.status).toBe(200);
    leaving.abort();
    await streamClosed;
  });

  it('injects the inspector into page loads and strips frame-blocking headers', async () => {
    const res = await fetch(`${proxyUrl}/page`, { headers: document });
    const body = await res.text();
    expect(body).toContain(
      '<head><script src="/__canvas/early.js" data-canvas-early></script>' +
        '<script src="/__canvas/inspector.js" data-canvas-inspector defer></script>',
    );
    expect(res.headers.get('x-frame-options')).toBeNull();
    expect(res.headers.get('content-security-policy')).toBeNull();
    // Sent on as it comes, so with no length, rather than a wrong one.
    expect(res.headers.get('content-length')).toBeNull();
  });

  it("leaves HTML fetched by the app's own code alone", async () => {
    const res = await fetch(`${proxyUrl}/page`, { headers: { 'sec-fetch-dest': 'empty', accept: 'text/html' } });
    expect(await res.text()).toBe(PAGE);
  });

  it('decompresses gzipped pages before injecting', async () => {
    const res = await fetch(`${proxyUrl}/gzip`, { headers: document });
    expect(res.headers.get('content-encoding')).toBeNull();
    expect(await res.text()).toContain('data-canvas-inspector');
  });

  it('rewrites redirects to the target back onto the proxy', async () => {
    const res = await fetch(`${proxyUrl}/redirect`, { redirect: 'manual' });
    expect(res.headers.get('location')).toBe('/page');
  });

  it('presents requests to the target as its own (host and origin)', async () => {
    const res = await fetch(`${proxyUrl}/headers`, { headers: { origin: proxyUrl } });
    expect(await res.json()).toEqual({ host: new URL(upstreamOrigin).host, origin: upstreamOrigin });
  });

  it('passes other responses through byte for byte', async () => {
    const res = await fetch(`${proxyUrl}/binary`);
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0, 1, 2, 255]);
  });

  it('tunnels websocket upgrades both ways', async () => {
    const received: string[] = [];
    const socket = await new Promise<import('node:stream').Duplex>((resolve, reject) => {
      const req = http.request(`${proxyUrl}/hmr`, { headers: { connection: 'Upgrade', upgrade: 'canvas-test' } });
      // Bytes that arrive with the 101 response come in `head`.
      req.on('upgrade', (_res, s, head) => {
        received.push(String(head));
        resolve(s);
      });
      req.on('error', reject);
      req.end();
    });
    socket.on('data', (d) => received.push(String(d)));
    socket.write('ping');
    // Heard when the echo has come back through the tunnel, which takes as long as the machine lets it.
    await vi.waitFor(() => expect(received.join('')).toBe('helloecho:ping'), { timeout: 20_000 });
    socket.destroy();
  });

  it('explains an unreachable target instead of hanging', async () => {
    const dead = new TargetProxy('http://127.0.0.1:1');
    const server = http.createServer((req, res) => dead.web(req, res));
    const url = `http://127.0.0.1:${await listen(server)}`;
    const res = await fetch(`${url}/`, { headers: document });
    server.close();
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("Canvas can't reach");
  });
});

describe('the status each page was served with', () => {
  it("is remembered for the pages a screen loads, by path and query, not for the app's own fetches nor a headless browser's own loads", async () => {
    const app = http.createServer((req, res) => {
      const broken = req.url?.startsWith('/broken');
      res.writeHead(broken ? 500 : 200, { 'content-type': 'text/html' }).end('<h1>x</h1>');
    });
    const proxy = new TargetProxy(`http://127.0.0.1:${await listen(app)}`);
    const front = http.createServer((req, res) => proxy.web(req, res));
    const url = `http://127.0.0.1:${await listen(front)}`;
    const screen = { 'sec-fetch-dest': 'iframe', accept: 'text/html' };
    await (await fetch(`${url}/broken?x=1`, { headers: screen })).text();
    await (await fetch(`${url}/fine`, { headers: screen })).text();
    await (await fetch(`${url}/broken/api`, { headers: { 'sec-fetch-dest': 'empty', accept: 'text/html' } })).text();
    // screenshot_page and canvas publish load a page at the top of a browser of their own, with no cookies.
    await (await fetch(`${url}/fine`, { headers: document })).text();
    await (await fetch(`${url}/headless`, { headers: document })).text();
    app.close();
    front.close();
    const seen = ['/broken?x=1', '/fine', '/broken/api', '/headless'].map((p) => proxy.pages.of(p));
    expect(seen).toEqual([500, 200, null, null]);
  });
});
