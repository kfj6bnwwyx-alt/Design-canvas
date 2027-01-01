import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { startCanvas } from './canvas.ts';
import { fetchAsPage } from './fetchAsPage.ts';
import type { AppFetch } from './publish/appFetch.ts';
import { storiesOf, storyIndexReader } from './stories.ts';

const storyReader = (o: Parameters<typeof storyIndexReader>[0]) => storiesOf(storyIndexReader(o));

const at = { live: new URL('http://127.0.0.1:6006/some/page'), named: new URL('http://localhost:6006') };
const answering =
  (body: string, type = 'application/json'): AppFetch =>
  async () => ({ type, bytes: new TextEncoder().encode(body) });
const read = (fetchApp: AppFetch) => storyReader({ app: () => at, fetchApp })();

describe('storyReader', () => {
  it('asks the live app for its index, each time', async () => {
    const asked: string[][] = [];
    const body = JSON.stringify({ entries: { 'a--b': { type: 'story', id: 'a--b', title: 'A', name: 'B' } } });
    const reader = storyReader({
      app: () => at,
      fetchApp: async (url, want) => {
        asked.push([url, want]);
        return answering(body)(url, want);
      },
    });
    expect(await reader()).toEqual([{ id: 'a--b', title: 'A', name: 'B' }]);
    await reader();
    expect(asked).toEqual([
      ['http://127.0.0.1:6006/index.json', 'asset'],
      ['http://127.0.0.1:6006/index.json', 'asset'],
    ]);
  });

  it('gives none for an app without them, and fails where they can’t be read', async () => {
    expect(await read(async () => ({ why: 'the app answered 404', status: 404 }))).toEqual([]);
    expect(await read(answering('<!doctype html><title>x</title>', 'text/html'))).toEqual([]);
    await expect(read(answering('{"entries":'))).rejects.toThrow('its index of them is broken');
    await expect(read(async () => ({ why: 'the app didn’t answer' }))).rejects.toThrow('didn’t answer');
  });

  it('tells an app that is no Storybook from one that couldn’t be asked', async () => {
    const is = (fetchApp: AppFetch) => storyIndexReader({ app: () => at, fetchApp })();
    const none = { stories: [], storybook: false };
    expect(await is(async () => ({ why: 'the app answered 404', status: 404 }))).toEqual(none);
    expect(await is(answering('<!doctype html><title>x</title>', 'text/html'))).toEqual(none);
    expect(await is(answering('{"entries":{}}'))).toEqual({ stories: [], storybook: true });
    // Storybook answers so while one of its stories' files has an error.
    const failed = { why: 'the app answered 500', status: 500 };
    expect(await is(async () => failed)).toEqual({ stories: [], storybook: null, why: failed.why });
    expect(await is(async () => ({ why: 'the app didn’t answer', down: true }))).toMatchObject({ storybook: null });
  });

  it('asks nothing where there’s no app to ask', async () => {
    let asked = 0;
    const reader = storyReader({
      app: () => null,
      fetchApp: async () => {
        asked++;
        return { why: 'x' };
      },
    });
    expect(await reader()).toEqual([]);
    expect(asked).toBe(0);
  });
});

describe('GET /__canvas/api/stories', () => {
  it('answers with the target’s stories', async () => {
    // Past what a sitemap may be, so the index is read at its own limit.
    const notes = 'x'.repeat(600 * 1024);
    const index = { entries: { 'a--b': { type: 'story', id: 'a--b', title: 'A', name: 'B', notes } } };
    let status = 200;
    const storybook = http.createServer((req, res) =>
      res.writeHead(req.url === '/index.json' ? status : 404).end(JSON.stringify(index)),
    );
    await new Promise<void>((done) => storybook.listen(0, '127.0.0.1', done));
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-stories-'));
    const target = `http://127.0.0.1:${(storybook.address() as AddressInfo).port}`;
    const canvas = await startCanvas({ target, port: 0, dev: false, project: root });
    try {
      const port = (canvas.address() as AddressInfo).port;
      const res = await fetchAsPage(`http://localhost:${port}/__canvas/api/stories`);
      expect(await res.json()).toEqual({ stories: [{ id: 'a--b', title: 'A', name: 'B' }] });
      status = 500;
      const failed = await fetchAsPage(`http://localhost:${port}/__canvas/api/stories`);
      expect(await failed.json()).toEqual({ stories: [], unread: 'the app answered 500' });
    } finally {
      canvas.close();
      storybook.close();
      await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});
