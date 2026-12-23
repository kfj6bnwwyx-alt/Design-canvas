import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localAddresses, readAppPage } from './pageFetch.ts';

let server: http.Server;
let base: URL;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const to: Record<string, string> = { '/in': '/page', '/out': 'http://elsewhere.invalid/', '/loop': '/loop' };
    const url = req.url ?? '/';
    if (to[url]) return void res.writeHead(302, { location: to[url] }).end();
    if (url === '/page')
      return void res
        .writeHead(200, { 'content-type': 'text/html; charset=latin1' })
        .end(Buffer.from('<p>caf\xe9</p>', 'latin1'));
    if (url === '/data') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    res.writeHead(404, { 'content-type': 'text/html' }).end('<p>no</p>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
});
afterAll(() => {
  server.close();
});

describe('readAppPage', () => {
  it('reads a page, following the app’s own redirects and its charset', async () => {
    expect(await readAppPage({ base }, '/in')).toEqual({ html: '<p>café</p>' });
  });

  it('says why it has none', async () => {
    for (const [page, why] of [
      ['/out', 'another address'],
      ['/loop', 'more than 5 times'],
      ['/data', 'a web page'],
      ['/gone', 'answered 404'],
      ['//elsewhere.invalid/x', 'on the app'],
    ]) {
      expect(JSON.stringify(await readAppPage({ base }, page))).toContain(why);
    }
  });
});

describe('localAddresses', () => {
  it('makes the site’s full addresses in links and sources paths, and no others', () => {
    const html =
      '<link href="https://site.example/a.css"><img src = \'https://site.example/i.png\'><a href="https://site.example.evil/x">y</a>';
    expect(localAddresses(html, ['https://site.example'])).toBe(
      '<link href="/a.css"><img src = \'/i.png\'><a href="https://site.example.evil/x">y</a>',
    );
  });
});
