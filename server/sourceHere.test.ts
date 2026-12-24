// A canvas in front of a deployed site whose source is here, whole: what lets a run start, and what holds its tools.
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type CanvasServer, startCanvas } from './canvas.ts';
import { RUN_HEADER } from './claude/command.ts';

vi.setConfig({ testTimeout: 30_000 });

let root: string;
let site: http.Server;
let asked: string[];
let canvas: CanvasServer | undefined;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-source-'));
  asked = [];
  site = http.createServer((req, res) => {
    asked.push(req.url ?? '');
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><p>Hi</p>');
  });
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
});
afterEach(async () => {
  canvas?.close();
  canvas = undefined;
  site.close();
  // The canvas may still be writing its own files as it goes.
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function open(sourceHere: boolean) {
  // An address of this machine that the canvas doesn't know for one, so it stands for a site elsewhere.
  const target = `http://0.0.0.0:${(site.address() as AddressInfo).port}`;
  const claudeBin = path.resolve('fixtures/fake-claude.mjs');
  canvas = await startCanvas({ target, port: 0, dev: false, project: root, claudeBin, sourceHere });
  const at = `http://localhost:${(canvas.address() as AddressInfo).port}/__canvas`;
  const { unavailable } = await fetch(`${at}/api/claude`).then((r) => r.json());
  return { at, unavailable };
}

/** Where a run asks for `page` to be put on the board; the token is no run's, and still held to what a run may load. */
async function runAdds(at: string, page: string) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const requestInit = { headers: { [RUN_HEADER]: 'over' } };
  await client.connect(new StreamableHTTPClientTransport(new URL(`${at}/mcp`), { requestInit }));
  const answer = await client.callTool({ name: 'add_screen', arguments: { page } });
  await client.close();
  return JSON.stringify(answer.content);
}

it('runs Claude, whose tools ask the site only for pages the canvas knows', async () => {
  const { at, unavailable } = await open(true);
  expect(unavailable).toBeNull();
  expect(await runAdds(at, '/what-i-read')).toContain("isn't a page the board shows");
  expect(asked).not.toContain('/what-i-read');
  await runAdds(at, '/');
  expect(asked).toContain('/');
});

it('runs nobody without being told the source is here', async () => {
  expect((await open(false)).unavailable).toContain('another machine');
});
