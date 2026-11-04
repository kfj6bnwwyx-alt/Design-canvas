import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { json, readJson, refuse, safely } from './http.ts';

let server: http.Server;

const start = async (listener: http.RequestListener) => {
  server = http.createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

afterEach(() => new Promise((resolve) => server.close(resolve)));

describe('safely', () => {
  it('answers when a handler throws, and when its promise fails, and stays up', async () => {
    const url = await start(
      safely((req) => {
        if (req.url === '/sync') throw new Error('sync');
        return Promise.reject(new Error('async'));
      }),
    );
    expect(await (await fetch(`${url}/sync`)).text()).toBe('sync');
    expect(await (await fetch(`${url}/async`)).text()).toBe('async');
    expect((await fetch(`${url}/sync`)).status).toBe(500);
  });
});

describe('readJson', () => {
  it("says it's too large, rather than dropping the connection", async () => {
    const url = await start((req, res) =>
      readJson(req, 10)
        .then((body) => json(res, body))
        .catch((err: Error) => refuse(res, err)),
    );
    const res = await fetch(url, { method: 'POST', body: JSON.stringify('x'.repeat(100_000)) });
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: expect.stringContaining('too large') });
  });
});
