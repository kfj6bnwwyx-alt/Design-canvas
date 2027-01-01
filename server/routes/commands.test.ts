import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startCanvas } from '../canvas.ts';
import { fetchAsPage } from '../fetchAsPage.ts';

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
  fetchAsPage(`${origin}/__canvas/api/commands/claim`, {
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

it('takes neither a claim nor an answer from a program that only writes the canvas’s Origin', async () => {
  for (const name of ['commands/claim', 'proposal-outcome']) {
    const sent = {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify({ id: 'o1', tab: 't1', requestId: 'o1' }),
    };
    expect((await fetch(`${origin}/__canvas/api/${name}`, sent)).status, name).toBe(403);
  }
});

describe('announcing a saved board', () => {
  it('tells the open tabs which tab saved it', async () => {
    const stream = await fetchAsPage(`${origin}/__canvas/api/events?tab=t9`, { headers: { origin } });
    const reader = stream.body?.getReader();
    await fetchAsPage(`${origin}/__canvas/api/board/saved`, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ version: 2, frames: [], notes: [], connectors: [], savedBy: 'p_a' }),
    });
    let heard = '';
    const decoder = new TextDecoder();
    while (reader && !heard.includes('board-changed')) heard += decoder.decode((await reader.read()).value);
    await reader?.cancel();
    expect(heard).toContain('event: board-changed');
    expect(heard).toContain('"savedBy":"p_a"');
  });
});
