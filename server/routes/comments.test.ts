import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startCanvas } from '../canvas.ts';
import { fetchAsPage } from '../fetchAsPage.ts';

vi.setConfig({ testTimeout: 30_000 });

let server: http.Server;
let api: string;
let root: string;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-describe-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root, noApp: true });
  api = `http://localhost:${(server.address() as AddressInfo).port}/__canvas/api`;
});

afterAll(async () => {
  server.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const post = async (name: string, body: unknown) => {
  const res = await fetchAsPage(`${api}/${name}`, { method: 'POST', body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};

const element = {
  page: '/account',
  selector: 'div.card',
  text: 'Balance $5',
  html: '<div class="card">Balance <span class="balance">$5</span></div>',
};
const masked = {
  ...element,
  text: 'Balance ██',
  html: '<div class="card">Balance <span class="balance" data-canvas-masked="">██</span></div>',
};

describe('POST comments/describe', () => {
  it('takes a description only under the list as the file has it, and marks it with that list', async () => {
    const anchor = { kind: 'element', ...element, offset: { x: 0, y: 0 } };
    const made = (await post('comments', { anchor, body: 'Tidy' })).body.thread;
    await fs.mkdir(path.join(root, '.canvas'), { recursive: true });
    await fs.writeFile(path.join(root, '.canvas', 'private.json'), JSON.stringify({ selectors: ['.balance'] }));

    const stale = await post('comments/describe', { id: made.id, element: { ...masked, leftOut: ['.name'] } });
    expect(stale.body.thread.anchor).toEqual(made.anchor);

    const done = await post('comments/describe', {
      id: made.id,
      element: { ...masked, leftOut: ['.balance', '.made-up'] },
    });
    expect(done.status).toBe(200);
    expect(done.body.thread.anchor).toEqual({ ...anchor, ...masked, leftOut: ['.balance'] });
    expect(done.body.thread.messages).toEqual(made.messages);
  });

  it('refuses what is not an element, and a thread that is not there', async () => {
    expect((await post('comments/describe', { id: 't1', element: { page: 'x' } })).status).toBe(400);
    expect((await post('comments/describe', { id: 't_none', element: masked })).status).toBe(404);
  });
});
