// The app's port in front of a site, whole: what a draft may have the site asked for, and that an app on this machine is
// left alone (askedPaths.ts).
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CanvasServer, startCanvas } from './canvas.ts';
import { MOST_SHEETS } from './sheetPaths.ts';

const SHEET = '@font-face { font-family: f; src: url(/fonts/f.woff2?v=1) } p { background: url(/bg.png) }';
const PRICING =
  '<!doctype html><style>@import "/themed.css";</style><link rel="stylesheet" href="/style.css?v=2"><img src="logo.png"><h1>Pricing</h1><p class="plan">Basic</p><a href="/linked">more</a>';

const SHEETS: Record<string, string> = { '/style.css': SHEET, '/themed.css': 'p { cursor: url(/c.cur), auto }' };

const themed = SHEETS['/themed.css'];
let root: string;
let site: http.Server;
let seen: { url: string; referer?: string }[];
let canvas: CanvasServer | undefined;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-asked-'));
  seen = [];
  site = http.createServer((req, res) => {
    seen.push({ url: req.url ?? '', referer: req.headers.referer });
    if (req.url === '/pricing') return void res.writeHead(200, { 'content-type': 'text/html' }).end(PRICING);
    res.writeHead(200, { 'content-type': 'text/css' }).end(SHEETS[req.url ?? ''] ?? 'p{}');
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
});
afterEach(async () => {
  SHEETS['/themed.css'] = themed;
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

/** `draft_screen` as a connected session calls it, over the canvas's MCP server. */
async function draftFromPricing() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'test', version: '1.0.0' });
  const shell = ((canvas as CanvasServer).address() as AddressInfo).port;
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${shell}/__canvas/mcp`)));
  const element_html = '<p class="plan">Pro<img src="/what-i-read-element"></p>';
  const answer = await client.callTool({
    name: 'draft_screen',
    arguments: {
      name: 'Pro',
      from_page: '/pricing',
      selector: 'p.plan',
      element_html,
      css: 'p { background: url(/what-i-read-css) }',
    },
  });
  await client.close();
  expect(answer.isError).toBeFalsy();
  return JSON.parse((answer.content as { text: string }[])[0].text) as Record<string, unknown>;
}

it('gets what a page read to draw it over names, and nothing the draft’s writer added', async () => {
  const port = await open('0.0.0.0');
  await draftFromPricing();
  expect(await get(port, '/style.css', draft)).toBe(200);
  expect(await get(port, '/logo.png', { ...draft, 'sec-fetch-dest': 'image' })).toBe(200);
  for (const url of ['/what-i-read-element', '/what-i-read-css', '/linked'])
    expect(await get(port, url, draft)).toBe(404);
  expect(seen.map((s) => s.url).filter((url) => url.includes('what-i-read'))).toEqual([]);
});

it('gets what that page’s stylesheets name too, read by the canvas before the draft is drawn', async () => {
  const port = await open('0.0.0.0');
  await draftFromPricing();
  // Each sheet asked once by the canvas, without its query.
  expect(seen.map((s) => s.url)).toEqual(expect.arrayContaining(['/style.css', '/themed.css']));
  for (const url of ['/fonts/f.woff2', '/bg.png', '/c.cur'])
    expect(await get(port, url, { ...draft, 'sec-fetch-dest': 'image' })).toBe(200);
});

it('says in its reply when the page’s stylesheets weren’t all read', async () => {
  await open('0.0.0.0');
  expect(await draftFromPricing()).not.toHaveProperty('notAllRead');
  SHEETS['/themed.css'] = Array.from({ length: MOST_SHEETS }, (_, i) => `@import "/more-${i}.css";`).join('');
  expect((await draftFromPricing()).notAllRead).toContain(`only the first ${MOST_SHEETS} were read`);
});

it('reads no stylesheet of an app on this machine', async () => {
  await open('localhost');
  await draftFromPricing();
  expect(seen.map((s) => s.url)).toEqual(['/pricing']);
});

it('loads what it likes of an app on this machine, as before', async () => {
  const port = await open('localhost');
  expect(await get(port, '/never-asked.css?q=1', draft)).toBe(200);
  expect(await get(port, '/never-asked', {})).toBe(200);
  // The query goes, as it has; where it was asked from is the app's to know.
  expect(seen.map((s) => s.url)).toEqual(['/never-asked.css', '/never-asked']);
  expect(seen[0].referer).toBe(draft.referer);
});
