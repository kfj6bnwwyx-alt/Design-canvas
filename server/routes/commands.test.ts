import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startCanvas } from '../canvas.ts';

let server: http.Server;
let origin: string;
let root: string;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-commandroutes-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root, noApp: true });
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const claim = (body: unknown, from = origin) =>
  fetch(`${origin}/__canvas/api/commands/claim`, {
    method: 'POST',
    headers: { origin: from, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('claiming a board command', () => {
  it('gives nothing for a request nobody asked, or a body that names none', async () => {
    expect(await (await claim({ id: 'o1', tab: 't1' })).json()).toEqual({ won: false });
    expect(await (await claim({ id: 'o1' })).json()).toEqual({ won: false });
    expect(await (await claim({ id: 'o1', tab: 'not a tab id!' })).json()).toEqual({ won: false });
    expect(await (await claim({ id: 7, tab: 't1' })).json()).toEqual({ won: false });
    expect(await (await claim({})).json()).toEqual({ won: false });
  });

  it('refuses a claim from another origin, as every route on the port does', async () => {
    expect((await claim({ id: 'o1', tab: 't1' }, 'http://evil.example')).status).toBe(403);
  });
});
