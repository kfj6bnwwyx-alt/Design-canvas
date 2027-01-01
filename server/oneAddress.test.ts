import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { listen } from './canvas/servers.ts';
import { oneAddress } from './oneAddress.ts';

const servers: http.Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});

async function canvas(): Promise<number> {
  const open = oneAddress((_req, res) => void res.end('the canvas'));
  const server = http.createServer((req, res) => open(req, res, () => {}));
  servers.push(server);
  return listen(server, 0);
}

/** A program on `localhost` by its other address, as many dev servers are. */
async function beside(port: number) {
  const other = http.createServer((_req, res) => void res.end('another program'));
  servers.push(other);
  await new Promise<void>((done) => other.listen(port, '::1', done));
}

const PAGE = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
const go = async (port: number, path: string, { host = `127.0.0.1:${port}`, method = 'GET', headers = PAGE } = {}) =>
  new Promise<{ status?: number; to?: string }>((resolve, reject) => {
    http
      .request({ host: '127.0.0.1', port, path, method, headers: { ...headers, host } }, (res) => {
        res.resume();
        resolve({ status: res.statusCode, to: res.headers.location });
      })
      .on('error', reject)
      .end();
  });

describe('oneAddress', () => {
  it('sends the canvas’s page opened at 127.0.0.1 to the address the canvas prints, as it was asked for', async () => {
    const port = await canvas();
    expect(await go(port, '/__canvas/?rest-after=1')).toEqual({
      status: 302,
      to: `http://localhost:${port}/__canvas/?rest-after=1`,
    });
    expect((await go(port, '/__canvas/')).to).toBe(`http://localhost:${port}/__canvas/`);
    // Which it then answers, and doesn't send on.
    expect(await (await fetch(`http://127.0.0.1:${port}/__canvas/`, { headers: PAGE })).text()).toBe('the canvas');
  });

  it('leaves it where localhost is another program’s', async () => {
    const port = await canvas();
    await beside(port);
    expect(await go(port, '/__canvas/')).toMatchObject({ status: 200 });
  });

  it('is for opening the page alone, at that one name and this port', async () => {
    const port = await canvas();
    const same: Parameters<typeof go>[2][] = [
      { host: `localhost:${port}` },
      { host: `any.localhost:${port}` },
      // Come by a tunnel or a proxy, which has a port of its own.
      { host: '127.0.0.1:9' },
      { host: '127.0.0.1' },
      { method: 'POST' },
      { method: 'HEAD' },
      // A script, a style, and a program that asks whether the canvas is there.
      { headers: { accept: '*/*' } },
    ];
    for (const how of same) expect((await go(port, '/__canvas/', how)).status, JSON.stringify(how)).toBe(200);
  });
});
