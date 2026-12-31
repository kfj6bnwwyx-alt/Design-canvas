import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appFetcher } from './appFetch.ts';

let server: http.Server;
let origin: string;
let seen: http.IncomingHttpHeaders[] = [];

beforeAll(async () => {
  server = http.createServer((req, res) => {
    seen.push(req.headers);
    if (req.url === '/redirect') return res.writeHead(302, { location: 'http://elsewhere.example/x.css' }).end();
    if (req.url === '/missing') return res.writeHead(404).end('no');
    if (req.url === '/big.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.alloc(5000));
    if (req.url === '/a.css') return res.writeHead(200, { 'content-type': 'text/css' }).end('a{}');
    res.writeHead(200).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('appFetcher', () => {
  const fetchApp = appFetcher(1000);

  it('gives the bytes and the type the app said', async () => {
    const got = await fetchApp(`${origin}/a.css`, 'css');
    expect(got).toMatchObject({ type: 'text/css' });
    expect('bytes' in got && Buffer.from(got.bytes).toString()).toBe('a{}');
  });

  it('asks for what the page needs, and sends no cookie', async () => {
    seen = [];
    await fetchApp(`${origin}/a.css`, 'css');
    expect(seen[0].accept).toContain('text/css');
    expect(seen[0].cookie).toBeUndefined();
  });

  it('does not follow a redirect, which could lead anywhere', async () => {
    expect(await fetchApp(`${origin}/redirect`, 'css')).toEqual({
      why: 'the app sends it somewhere else',
      status: 302,
    });
  });

  it('says what the app answered when it is not a file', async () => {
    expect(await fetchApp(`${origin}/missing`, 'image')).toEqual({ why: 'the app answered 404', status: 404 });
  });

  it('stops at the most a file may be', async () => {
    expect(await fetchApp(`${origin}/big.png`, 'image')).toMatchObject({ why: expect.stringContaining('over') });
  });

  it('says the app is down when nothing is listening', async () => {
    const closed = http.createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    expect(await fetchApp(`http://127.0.0.1:${port}/a.css`, 'css')).toMatchObject({ down: true });
  });
});
