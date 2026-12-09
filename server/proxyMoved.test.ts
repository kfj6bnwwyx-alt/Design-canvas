import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { TargetProxy } from './proxy.ts';

let app: http.Server;
let front: http.Server;
let appOrigin: string;
let frontUrl: string;
let proxy: TargetProxy;

const listen = (server: http.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );

beforeAll(async () => {
  app = http.createServer((req, res) => {
    if (req.url === '/redirect') return res.writeHead(302, { location: `${appOrigin}/there` }).end();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ host: req.headers.host, origin: req.headers.origin }));
  });
  appOrigin = `http://127.0.0.1:${await listen(app)}`;
  // Pointed at a port nothing serves, the way a dev server that came up elsewhere leaves it.
  proxy = new TargetProxy('http://127.0.0.1:1/');
  front = http.createServer((req, res) => proxy.web(req, res));
  frontUrl = `http://127.0.0.1:${await listen(front)}`;
});

afterAll(() => {
  front.close();
  app.close();
});

it('sends requests where the app came up, as if made to it there', async () => {
  expect((await fetch(`${frontUrl}/x`)).status).toBe(502);
  proxy.address.moveTo(new URL(appOrigin));
  const res = await fetch(`${frontUrl}/x`, { headers: { origin: frontUrl } });
  expect(await res.json()).toEqual({ host: new URL(appOrigin).host, origin: appOrigin });
  const moved = await fetch(`${frontUrl}/redirect`, { redirect: 'manual' });
  expect(moved.headers.get('location')).toBe('/there');
  expect(proxy.target.href).toBe('http://127.0.0.1:1/');
});
