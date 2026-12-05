import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { announcedAddresses } from './devAddress.ts';
import { servesPage, sortOut } from './devFollow.ts';

const target = new URL('http://localhost:5173/en/');
const sort = (output: string, own: number[] = []) => {
  const { urls, notFollowed } = sortOut(announcedAddresses(output), target, own);
  return { urls: urls.map((u) => u.href), notFollowed };
};

describe('sortOut', () => {
  it('lists every announced server to try, in order', () => {
    const output = '[api] API server listening on port 8787\n[web]   ➜  Local:   http://localhost:5174/';
    expect(sort(output)).toEqual({ urls: ['http://localhost:8787/', 'http://localhost:5174/'], notFollowed: null });
  });

  it("passes over the canvas's own ports, and says so", () => {
    expect(sort('Local: http://localhost:4401/', [4401])).toEqual({
      urls: [],
      notFollowed: { address: 'http://localhost:4401/', why: 'canvas' },
    });
  });

  it('passes over another protocol, and says so', () => {
    expect(sort('Local: https://localhost:5174/')).toEqual({
      urls: [],
      notFollowed: { address: 'https://localhost:5174/', why: 'protocol' },
    });
  });

  it("tries the other names for the target's own port", () => {
    expect(sort('Local: http://localhost:5173/').urls).toEqual(['http://127.0.0.1:5173/', 'http://[::1]:5173/']);
  });
});

describe('servesPage', () => {
  it('is a page served as HTML, or sent on, and not anything else', async () => {
    const server = http.createServer((q, s) => {
      if (q.url === '/page') s.writeHead(200, { 'content-type': 'text/html' }).end('<h1>');
      else if (q.url === '/moved') s.writeHead(302, { location: '/page' }).end();
      else if (q.url === '/slow') setTimeout(() => s.writeHead(200, { 'content-type': 'text/html' }).end(), 300);
      else s.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const at = (path: string) => new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    expect(await servesPage(at('/page'))).toBe(true);
    expect(await servesPage(at('/moved'))).toBe(true);
    expect(await servesPage(at('/api'))).toBe(false);
    expect(await servesPage(at('/slow'), 100)).toBe(false);
    expect(await servesPage(at('/slow'), 2000)).toBe(true);
    server.close();
  });
});
