import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startCanvas } from '../canvas.ts';
import { fetchAsPage } from '../fetchAsPage.ts';
import { readerScript } from '../snapshotPage.ts';

// The built scripts aren't there in a worktree nobody has built: a unit test serves a stand-in for them.
const STAND_IN = '/* stand-in */';
vi.mock('../shellFiles.ts', async () => {
  const { readerScript } = await import('../snapshotPage.ts');
  const script = async (res: http.ServerResponse) => {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' });
    res.end('/* stand-in */');
  };
  return {
    shellAssets: async () => ({
      shell: (_req: http.IncomingMessage, res: http.ServerResponse) => void res.writeHead(404).end(),
      inspector: script,
      early: script,
      reader: async () => readerScript('/* stand-in */'),
    }),
  };
});

type Canvas = http.Server & { draftsServer: http.Server };

async function open(options: { review?: { headers?: Record<string, string> }; target?: string } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-snaproutes-'));
  // An app that answers, as a snapshot is kept only while one does.
  const app = http.createServer((_req, res) => res.end('<p>app</p>'));
  await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve));
  const appUrl = `http://127.0.0.1:${(app.address() as AddressInfo).port}/`;
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  const server = (await startCanvas({
    port: 0,
    appPort: 0,
    draftPort: 0,
    dev: false,
    project: root,
    ...options,
    target: options.target ?? appUrl,
  })) as Canvas;
  const origin = `http://localhost:${(server.address() as AddressInfo).port}`;
  const drafts = `http://localhost:${(server.draftsServer.address() as AddressInfo).port}`;
  const ask = (where: string, method = 'GET', body?: unknown, from = origin) =>
    fetchAsPage(`${origin}/__canvas/api/${where}`, {
      method,
      headers: { origin: from, 'content-type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const close = async () => {
    server.close();
    app.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  };
  return { root, ask, drafts, close };
}

describe('what the project leaves out', () => {
  it.each([
    ['an app on this machine', {}],
    ['a site under review', { review: {} }],
  ])('is said with the canvas’s config, snapshots or not: %s', async (_, options) => {
    const canvas = await open(options);
    const said = async () => (await (await canvas.ask('config')).json()).leaveOut;
    expect(await said()).toBeUndefined();
    await fs.mkdir(path.join(canvas.root, '.canvas'), { recursive: true });
    const file = path.join(canvas.root, '.canvas', 'private.json');
    await fs.writeFile(file, JSON.stringify({ selectors: ['[data-pii]'] }));
    expect(await said()).toEqual({ selectors: ['[data-pii]'], problem: null });
    await fs.writeFile(file, 'nonsense');
    expect((await said()).problem).toContain('isn’t JSON');
    await canvas.close();
  });

  it('refuses a page that still has what is private in it in a way the board can tell', async () => {
    const canvas = await open();
    const html = '<p data-canvas-private>Jane</p>';
    const res = await canvas.ask('snapshots', 'PUT', { page: '/a', width: 1280, html, scrollY: 0 });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toContain('private');
    await canvas.close();
  });
});

describe('the snapshot routes', () => {
  let canvas: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    canvas = await open();
  });
  afterAll(() => canvas.close());

  it('keeps a page’s snapshot, lists it and serves it on the drafts’ origin, disarmed', async () => {
    expect(await (await canvas.ask('snapshots')).json()).toEqual({ on: true, snapshots: [] });
    const put = await canvas.ask('snapshots', 'PUT', {
      page: '/shop',
      width: 1280,
      html: '<p>Shop</p><img src=x onerror=alert(1)>',
      scrollY: 0,
    });
    expect(put.status).toBe(200);
    const { id } = await put.json();
    const list = await (await canvas.ask('snapshots')).json();
    expect(list.snapshots).toEqual([expect.objectContaining({ id, page: '/shop', width: 1280 })]);
    const served = await fetch(`${canvas.drafts}/__canvas-snapshot/${id}`);
    // The one script allowed is the inspector that reads, in the page and by its hash alone: no address, no nonce.
    const policy = served.headers.get('content-security-policy') ?? '';
    expect(policy).toContain(`script-src ${readerScript(STAND_IN)?.hash};`);
    expect(policy).not.toMatch(/script-src[^;]*(unsafe|nonce|http)/);
    const body = await served.text();
    expect(body).toContain('<p>Shop</p>');
    expect(body).not.toContain('onerror');
    expect(body.match(/<script[^>]*>/g)).toHaveLength(1);
    expect(body).toContain('data-canvas-board="http://localhost:');
    expect(body).toContain(`>${STAND_IN}</script>`);
    // Nothing asks for it any more.
    expect((await fetch(`${canvas.drafts}/__canvas-snapshot-inspector.js`, { redirect: 'manual' })).status).not.toBe(
      200,
    );
  });

  it('refuses a snapshot from another origin, or one that reads wrong', async () => {
    const good = { page: '/shop', width: 1280, html: '<p>x</p>', scrollY: 0 };
    expect((await canvas.ask('snapshots', 'PUT', good, 'http://localhost:1')).status).toBe(403);
    expect((await canvas.ask('snapshots', 'PUT', { ...good, page: 'https://evil.example/' })).status).toBe(400);
    expect((await canvas.ask('snapshots', 'PUT', { ...good, width: 'wide' })).status).toBe(400);
  });
});

describe('a canvas reviewing a site', () => {
  it('keeps no snapshots: a logged-in page of a deployed site has no business on disk', async () => {
    const canvas = await open({ review: {} });
    try {
      expect(await (await canvas.ask('snapshots')).json()).toEqual({ on: false, snapshots: [] });
      const put = await canvas.ask('snapshots', 'PUT', { page: '/', width: 1280, html: '<p>x</p>', scrollY: 0 });
      expect(put.status).toBe(409);
      await expect(fs.access(path.join(canvas.root, '.canvas/snapshots'))).rejects.toThrow();
    } finally {
      await canvas.close();
    }
  });
});

describe('a canvas in front of a deployed site, without --review', () => {
  it('keeps no snapshots either: the same test as for its cookies', async () => {
    const canvas = await open({ target: 'https://staging.example.com/' });
    try {
      expect(await (await canvas.ask('snapshots')).json()).toEqual({ on: false, snapshots: [] });
    } finally {
      await canvas.close();
    }
  });
});
