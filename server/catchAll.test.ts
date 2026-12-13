import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { answersEveryPath } from './catchAll.ts';

let server: http.Server | undefined;

afterEach(() => {
  server?.close();
  server = undefined;
});

async function app(answer: (url: string) => number): Promise<URL> {
  const made = http.createServer((req, res) => {
    res.statusCode = answer(req.url ?? '/');
    res.end('<html></html>');
  });
  server = made;
  await new Promise<void>((resolve) => made.listen(0, '127.0.0.1', resolve));
  return new URL(`http://127.0.0.1:${(made.address() as AddressInfo).port}`);
}

describe('answersEveryPath', () => {
  it('is true for an app that hands back its index for any path', async () => {
    expect(await answersEveryPath(await app(() => 200))).toBe(true);
  });

  it('is false for an app that has a 404 for a path no route uses', async () => {
    expect(await answersEveryPath(await app((url) => (url === '/' ? 200 : 404)))).toBe(false);
  });

  it('is true for an app that redirects every path, as a redirect passes for a page too; it is followed nowhere', async () => {
    expect(await answersEveryPath(await app(() => 302))).toBe(true);
  });

  it('is false when nothing answers', async () => {
    expect(await answersEveryPath(new URL('http://127.0.0.1:1'))).toBe(false);
  });
});
