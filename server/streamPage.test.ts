import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { TargetProxy } from './proxy.ts';
import { wholePageIn } from './streamPage.ts';

const document = { 'sec-fetch-dest': 'document', accept: 'text/html' };
const servers: http.Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
  for (const s of servers) s.closeAllConnections();
});

const listen = async (server: http.Server) => {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

/** The app, behind the proxy: `app` answers every request. */
async function through(app: http.RequestListener) {
  const proxy = new TargetProxy(await listen(http.createServer(app)));
  return listen(http.createServer((req, res) => proxy.web(req, res)));
}

/** Read `url` until `seen` has come, and say what had come by then. */
function readUntil(url: string, seen: string, headers: http.OutgoingHttpHeaders = document) {
  return new Promise<{ text: string; ended: boolean; res: http.IncomingMessage }>((resolve, reject) => {
    http
      .get(url, { headers }, (res) => {
        let text = '';
        res.on('data', (d: Buffer) => {
          text += d.toString('latin1');
          if (text.includes(seen)) resolve({ text, ended: false, res });
        });
        res.on('end', () => resolve({ text, ended: true, res }));
      })
      .on('error', reject);
  });
}

describe('a page streamed from the server', () => {
  it('shows its first part, with the inspector, while the rest is still coming', async () => {
    let finish = () => {};
    const url = await through((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><html><head><title>t</title></head><body><h1>First paint</h1>');
      finish = () => res.end('<p>the rest</p></body></html>');
    });
    const first = await readUntil(url, 'First paint');
    expect(first.ended).toBe(false);
    expect(first.text).toContain('<head><script src="/__canvas/early.js" data-canvas-early></script>');
    expect(first.text).toContain('data-canvas-inspector');
    finish();
  });

  it('does the same through gzip', async () => {
    let finish = () => {};
    const url = await through((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' });
      const gz = zlib.createGzip();
      gz.pipe(res);
      gz.write('<html><head></head><body><h1>First paint</h1>');
      gz.flush();
      finish = () => gz.end('</body></html>');
    });
    const first = await readUntil(url, 'First paint');
    expect(first.ended).toBe(false);
    expect(first.res.headers['content-encoding']).toBeUndefined();
    expect(first.text).toContain('data-canvas-inspector');
    finish();
  });

  it('sends a page it cannot unpack as it came, headers and all', async () => {
    const url = await through((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end('<html>not gzip</html>');
    });
    const all = await readUntil(url, '\0never');
    expect(all.text).toBe('<html>not gzip</html>');
    expect(all.res.headers['content-encoding']).toBe('gzip');
  });

  it('sends one in an encoding it does not know as it came', async () => {
    const url = await through((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'zstd' }).end('opaque');
    });
    const all = await readUntil(url, '\0never');
    expect(all.text).toBe('opaque');
  });

  it('answers a request for the headers only with them as they came', async () => {
    const url = await through((_req, res) =>
      res.writeHead(200, { 'content-type': 'text/html', 'content-length': '1234' }).end(),
    );
    const res = await fetch(url, { method: 'HEAD', headers: document });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-length')).toBe('1234');
  });

  it('leaves a response with no body alone', async () => {
    const url = await through((_req, res) =>
      res.writeHead(304, { 'content-type': 'text/html', etag: '"x"', 'content-length': '1234' }).end(),
    );
    const res = await fetch(url, { headers: { ...document, 'if-none-match': '"x"' } });
    expect(res.status).toBe(304);
    expect(res.headers.get('etag')).toBe('"x"');
    expect(res.headers.get('content-length')).toBe('1234');
  });

  it('sends part of a page, asked for by range, as it came', async () => {
    const part = '<head></head><p>par';
    const url = await through((_req, res) =>
      res
        .writeHead(206, {
          'content-type': 'text/html',
          'content-range': `bytes 0-${part.length - 1}/100`,
          'content-length': String(part.length),
        })
        .end(part),
    );
    const res = await fetch(url, { headers: { ...document, range: 'bytes=0-18' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe(`bytes 0-${part.length - 1}/100`);
    expect(await res.text()).toBe(part);
  });

  it('keeps a page in an encoding other than UTF-8 byte for byte', async () => {
    const page = Buffer.from([...Buffer.from('<head></head><p>'), 0xe9, 0xff, 0x80, ...Buffer.from('</p>')]);
    const url = await through((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(page));
    const all = await readUntil(url, '\0never');
    expect(Buffer.from(all.text, 'latin1').subarray(-7)).toEqual(page.subarray(-7));
  });
});

describe('wholePageIn', () => {
  it('is a page with a body, whole', () => {
    expect(wholePageIn('GET', 200, {})).toBe(true);
    expect(wholePageIn('POST', 404, {})).toBe(true);
    expect(wholePageIn('HEAD', 200, {})).toBe(false);
    for (const status of [101, 204, 206, 304]) expect(wholePageIn('GET', status, {})).toBe(false);
    expect(wholePageIn('GET', 200, { 'content-range': 'bytes 0-9/10' })).toBe(false);
  });
});
