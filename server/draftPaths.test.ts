// The app's port in front of a site, whole: what a draft may have the site asked for, and that an app on this machine is
// left alone (askedPaths.ts).
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CanvasServer, startCanvas } from './canvas.ts';

let root: string;
let site: http.Server;
let seen: { url: string; referer?: string }[];
let canvas: CanvasServer | undefined;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-asked-'));
  seen = [];
  site = http.createServer((req, res) => {
    seen.push({ url: req.url ?? '', referer: req.headers.referer });
    res.writeHead(200, { 'content-type': 'text/css' }).end('p{}');
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
});
afterEach(async () => {
  canvas?.close();
  canvas = undefined;
  site.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** A canvas in front of the site at `host`; `0.0.0.0` is this machine by a name the canvas takes for another's. */
async function open(host: string, review = false) {
  const target = `http://${host}:${(site.address() as AddressInfo).port}`;
  const more = review ? { review: {}, safe: { allow: [] } } : {};
  canvas = await startCanvas({ target, port: 0, dev: false, project: root, ...more });
  return (canvas.app.address() as AddressInfo).port;
}

/** A request as a browser makes it, which `fetch` won't send as given. */
const get = (port: number, url: string, headers: Record<string, string>) =>
  new Promise<number>((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: url, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      })
      .on('error', reject);
  });

const own = { 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'style', 'sec-fetch-mode': 'no-cors' };
const draft = { ...own, 'sec-fetch-site': 'same-site', referer: 'http://localhost:4402/__canvas-draft/what-i-read' };

describe.each([
  ['a site elsewhere', '0.0.0.0', false],
  ['a site under review', 'localhost', true],
])('a draft, before %s', (_what, host, review) => {
  it('has it asked for nothing its own pages haven’t loaded, and never told where the draft is', async () => {
    const port = await open(host, review);
    expect(await get(port, '/what-i-read.css', draft)).toBe(404);
    expect(seen).toEqual([]);
    expect(await get(port, '/app.css?v=1', own)).toBe(200);
    expect(await get(port, '/app.css?what-i-read', draft)).toBe(200);
    expect(seen.slice(1)).toEqual([{ url: '/app.css', referer: undefined }]);
  });
});

it('loads what it likes of an app on this machine, as before', async () => {
  const port = await open('localhost');
  expect(await get(port, '/never-asked.css?q=1', draft)).toBe(200);
  expect(await get(port, '/never-asked', {})).toBe(200);
  // The query goes, as it has; where it was asked from is the app's to know.
  expect(seen.map((s) => s.url)).toEqual(['/never-asked.css', '/never-asked']);
  expect(seen[0].referer).toBe(draft.referer);
});
