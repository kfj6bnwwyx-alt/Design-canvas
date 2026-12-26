import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { pathOk } from './pathWait.ts';

const servers: http.Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function serve(handler: http.RequestListener, host = '127.0.0.1'): Promise<number> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, host, r));
  return (server.address() as AddressInfo).port;
}

const never = () => new AbortController().signal;

describe('pathOk', () => {
  it('takes any status under 500, and asks for that path and nothing else', async () => {
    let status = 503;
    const asked: string[] = [];
    const port = await serve((req, res) => {
      asked.push(`${req.method} ${req.url} ${req.headers.host} ${req.headers.cookie ?? '-'}`);
      res.writeHead(status, { location: '/elsewhere', 'set-cookie': 'a=b' }).end('x');
    });
    expect(await pathOk(port, '/health?full=1', never())).toBe(false);
    for (status of [200, 302, 404, 499]) expect(await pathOk(port, '/health?full=1', never())).toBe(true);
    status = 500;
    expect(await pathOk(port, '/health?full=1', never())).toBe(false);
    // Each try is one request: no redirect followed, and no cookie carried from the one before.
    expect(asked).toEqual(Array(6).fill(`GET /health?full=1 localhost:${port} -`));
  });

  it('reaches a server that listens only on the IPv6 loopback', async () => {
    const port = await serve((_req, res) => res.end(), '::1');
    expect(await pathOk(port, '/', never())).toBe(true);
  });

  it('does not wait for a body', async () => {
    const port = await serve((_req, res) => {
      res.writeHead(200);
      res.write('the start of a body that never ends');
    });
    expect(await pathOk(port, '/', never())).toBe(true);
  });

  it('gives up on a try that is not answered, or called off', async () => {
    const port = await serve(() => {});
    expect(await pathOk(port, '/', never(), 100)).toBe(false);
    const stop = new AbortController();
    const waiting = pathOk(port, '/', stop.signal, 60_000);
    stop.abort();
    expect(await waiting).toBe(false);
  });

  it('is false when nothing listens', async () => {
    const port = await serve(() => {});
    servers.pop()?.close();
    expect(await pathOk(port, '/', never())).toBe(false);
  });
});
