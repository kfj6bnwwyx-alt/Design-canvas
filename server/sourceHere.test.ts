// A canvas in front of a deployed site whose source is here, whole: what lets a run start, and what holds its tools.
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agent } from './agents/types.ts';
import { type CanvasOptions, type CanvasServer, startCanvas } from './canvas.ts';
import { RUN_HEADER } from './claude/command.ts';
import { fetchAsPage } from './fetchAsPage.ts';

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
  vi.unstubAllEnvs();
  // The canvas may still be writing its own files as it goes.
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function open(sourceHere: boolean, more: Partial<CanvasOptions> = {}, host = '0.0.0.0') {
  // An address of this machine that the canvas doesn't know for one, so it stands for a site elsewhere.
  const target = `http://${host}:${(site.address() as AddressInfo).port}`;
  const claudeBin = path.resolve('fixtures/fake-claude.mjs');
  canvas = await startCanvas({ target, port: 0, dev: false, project: root, claudeBin, sourceHere, ...more });
  const at = `http://localhost:${(canvas.address() as AddressInfo).port}/__canvas`;
  const { unavailable, agent } = await fetchAsPage(`${at}/api/claude`).then((r) => r.json());
  const { notices } = await fetchAsPage(`${at}/api/config`).then((r) => r.json());
  return { at, unavailable, agent, notices: notices as string[] };
}

/** What a run's tool says; the token is no run's, and still held to what a run may load. */
async function asRun(at: string, name: string, args: Record<string, unknown>) {
  const client = new Client({ name: 'test', version: '1.0.0' });
  const requestInit = { headers: { [RUN_HEADER]: 'over' } };
  await client.connect(new StreamableHTTPClientTransport(new URL(`${at}/mcp`), { requestInit }));
  const answer = await client.callTool({ name, arguments: args });
  await client.close();
  return JSON.stringify(answer.content);
}

const runAdds = (at: string, page: string) => asRun(at, 'add_screen', { page });

/** Every tool that has the site asked for a page, asking for `page`. */
const loads = (page: string): [string, Record<string, unknown>][] => [
  ['add_screen', { page }],
  ['add_screens', { pages: [{ page }] }],
  ['screenshot_page', { page }],
  ['draft_screen', { name: 'Idea', from_page: page, selector: 'p', element_html: '<p>x</p>' }],
  ['promote_draft', { draft: '/__canvas-draft/idea', page }],
];

it('runs Claude, whose tools ask the site only for pages the canvas knows', async () => {
  const { at, unavailable } = await open(true);
  expect(unavailable).toBeNull();
  expect(await runAdds(at, '/what-i-read')).toContain("isn't a page the board shows");
  expect(asked).not.toContain('/what-i-read');
  await runAdds(at, '/');
  expect(asked).toContain('/');
});

it('runs nobody without being told the source is here', async () => {
  const { unavailable, notices } = await open(false);
  expect(unavailable).toContain('--source-here');
  expect(notices.join()).not.toContain('deploys to');
});

it('says what it changes and where that shows, without the folder’s path', async () => {
  const { notices } = await open(true);
  const said = notices.find((n) => n.includes('deploys to'));
  expect(said).toContain(`"${path.basename(await fs.realpath(root))}"`);
  expect(said).toContain('0.0.0.0:');
  expect(said).not.toContain(root);
});

it.each(['/?k=secret', '/#secret', '/orders?k=secret'])('has no tool of a run’s ask the site for %s', async (page) => {
  const { at } = await open(true);
  for (const [name, args] of loads(page)) await asRun(at, name, args);
  expect(asked.filter((url) => url.includes('secret'))).toEqual([]);
});

it('has no tool of a run’s ask the site for a page it isn’t known to have', async () => {
  const { at } = await open(true);
  for (const [name, args] of loads('/what-i-read')) await asRun(at, name, args);
  expect(asked).not.toContain('/what-i-read');
});

it('holds a run’s tools under --review too, though the site is at an address of this machine', async () => {
  const { at, unavailable, notices } = await open(true, { review: {}, safe: { allow: [] } }, 'localhost');
  expect(unavailable).toBeNull();
  expect(notices.join()).toContain('deploys to localhost:');
  expect(await runAdds(at, '/what-i-read')).toContain("isn't a page the board shows");
  expect(asked).not.toContain('/what-i-read');
});

it('runs Claude, though the saved conversation was another agent’s', async () => {
  await fs.mkdir(path.join(root, '.canvas'));
  await fs.writeFile(path.join(root, '.canvas', 'claude.json'), JSON.stringify({ agent: 'codex', turns: [] }));
  const codex = { id: 'codex', name: 'Codex', whyUnavailable: async () => null } as unknown as Agent;
  expect((await open(true, { otherAgents: [codex] })).agent).toBe('claude');
});

// A `.canvas/` comes with a clone, and nothing there, in the environment or sent to the canvas may turn Claude on.
describe('only the command line', () => {
  const YES = { sourceHere: true, 'source-here': true };

  async function plant() {
    await fs.mkdir(path.join(root, '.canvas'));
    const files = ['board.json', 'claude.json', 'config.json', 'settings.json', 'canvas.json', 'private.json'];
    for (const file of files) await fs.writeFile(path.join(root, '.canvas', file), JSON.stringify(YES));
    await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ canvas: YES, ...YES }));
    for (const name of ['CANVAS_SOURCE_HERE', 'SOURCE_HERE', 'npm_config_source_here']) vi.stubEnv(name, '1');
  }

  it('is not turned on by a project’s files or the environment', async () => {
    await plant();
    expect((await open(false)).unavailable).toContain('another machine');
  });

  it('is not turned on by a request', async () => {
    const { at } = await open(false);
    const body = JSON.stringify({ prompt: 'hello', mode: 'change', ...YES });
    // From the canvas's own page, or it would be refused for that alone.
    const init = { method: 'POST', headers: { origin: new URL(at).origin }, body };
    const asked = await fetchAsPage(`${at}/api/claude/ask?source-here=1`, init);
    expect(asked.status).toBe(409);
    for (const route of ['claude/agent', 'config']) await fetchAsPage(`${at}/api/${route}`, init);
    expect((await fetchAsPage(`${at}/api/claude`).then((r) => r.json())).unavailable).toContain('another machine');
  });

  it('is set in one place, from what was typed', async () => {
    const sources = await Promise.all(
      (await fs.readdir('server', { recursive: true }))
        .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
        .map(async (f) => [f.split(path.sep).join('/'), await fs.readFile(path.join('server', f), 'utf8')]),
    );
    const given = sources.flatMap(([file, text]) =>
      [...text.matchAll(/\bsourceHere(?:: (?!boolean)| = )([^,;\n]+)/g)].map((m) => `${file}: ${m[1]}`),
    );
    expect(given.sort()).toEqual(['canvas.ts: opts.sourceHere', "cli.ts: values['source-here']"]);
  });
});
