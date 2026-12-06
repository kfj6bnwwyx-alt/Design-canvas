import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serverErrorAt, serverErrorOn } from './pageAnswer.ts';

let server: http.Server;
const at = (path: string) => new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);

beforeAll(async () => {
  server = http.createServer((q, s) => {
    if (q.url === '/broken') s.writeHead(500, { 'content-type': 'text/html' }).end('<h1>Internal Server Error</h1>');
    else if (q.url === '/private') s.writeHead(401).end();
    else if (q.url === '/slow') setTimeout(() => s.writeHead(500).end(), 300);
    else s.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Good</h1>');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('serverErrorAt', () => {
  it('is a page the app answers with a server error', async () => {
    expect(await serverErrorAt(at('/broken'))).toBe(true);
    expect(await serverErrorAt(at('/shop?x=1'))).toBe(false);
  });

  it("isn't a page the browser may see otherwise: one asked for without its cookies, or no answer in time", async () => {
    expect(await serverErrorAt(at('/private'))).toBe(false);
    expect(await serverErrorAt(at('/slow'), 100)).toBe(false);
    expect(await serverErrorAt(new URL('http://127.0.0.1:1/'))).toBe(false);
  });

  it("asks only the app's own origin, whatever path it's given", async () => {
    expect(await serverErrorOn(at('/'), '/broken')).toBe(true);
    expect(await serverErrorOn(new URL('http://127.0.0.1:1/'), `//127.0.0.1:${at('/').port}/broken`)).toBe(false);
  });
});
