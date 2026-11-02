import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BoardFile } from './board.ts';
import { startCanvas } from './canvas.ts';

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'canvas-board-'));
const cleanUp = (dir: string) => fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
const board = { version: 2, frames: [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] };

describe('BoardFile', () => {
  it('keeps the board in .canvas/board.json, for the next start', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    await file.set(board);
    expect(file.get()).toEqual(board);

    const again = new BoardFile(root);
    await again.load();
    expect(again.get()).toEqual(board);

    await again.set(null);
    await expect(fs.stat(path.join(root, '.canvas', 'board.json'))).rejects.toThrow();
    await cleanUp(root);
  });

  it('applies writes in order, so the last one wins', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await Promise.all([file.set({ n: 1 }), file.set({ n: 2 }), file.set({ n: 3 })]);
    const again = new BoardFile(root);
    await again.load();
    expect(again.get()).toEqual({ n: 3 });
    await cleanUp(root);
  });

  it('starts empty when the file is damaged', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'board.json'), '{ not json');
    const file = new BoardFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    await cleanUp(root);
  });
});

describe('the board API', () => {
  let server: http.Server;
  let root: string;
  let url: string;

  beforeAll(async () => {
    root = await tempDir();
    server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
    url = `http://localhost:${(server.address() as AddressInfo).port}/__canvas/api/board/saved`;
  });

  afterAll(async () => {
    server.close();
    await cleanUp(root);
  });

  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  it('saves, returns and removes the board', async () => {
    expect(await (await fetch(url)).json()).toBeNull();
    expect((await post(board)).status).toBe(200);
    expect(await (await fetch(url)).json()).toEqual(board);
    expect((await fetch(url, { method: 'DELETE' })).status).toBe(200);
    expect(await (await fetch(url)).json()).toBeNull();
  });

  it('refuses anything but an object, and other origins', async () => {
    expect((await post([1, 2])).status).toBe(400);
    expect((await post('text')).status).toBe(400);
    expect((await post(board, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await fetch(url, { method: 'DELETE', headers: { origin: 'http://evil.example' } })).status).toBe(403);
  });
});
