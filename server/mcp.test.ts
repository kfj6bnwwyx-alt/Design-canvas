import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import { startCanvas } from './canvas.ts';

const edit = (id: string): Edit => ({
  id,
  framework: 'react',
  css: 'tailwind',
  element: { source: null, page: '/', selector: '.header', classes: 'py-3', text: 'Hi', html: '<div>Hi</div>' },
  changes: [{ prop: 'padding-top', from: 'py-3', to: 'pt-4' }],
  status: 'pending',
});

let server: http.Server;
let origin: string;
let root: string;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-mcp-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function connect(): Promise<Client> {
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/__canvas/mcp`)));
  return client;
}

const send = (edits: Edit[]) =>
  fetch(`${origin}/__canvas/api/edits`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ edits }),
  });

const textOf = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { type: string; text: string }[])[0].text;

describe('the canvas MCP server', () => {
  it('lists its tools and explains the workflow', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'get_pending_edits',
      'mark_applied',
      'mark_failed',
      'propose_variant',
      'resolve_name',
    ]);
    expect(client.getInstructions()).toMatch(/mark_applied/);
    await client.close();
  });

  it('hands Claude the pending edits and takes its reports', async () => {
    await send([edit('e_01'), edit('e_02')]);
    const client = await connect();

    const pending = JSON.parse(textOf(await client.callTool({ name: 'get_pending_edits', arguments: {} })));
    expect(pending.edits.map((e: Edit) => e.id)).toEqual(['e_01', 'e_02']);
    expect(pending.edits[0]).not.toHaveProperty('status');

    await client.callTool({ name: 'mark_applied', arguments: { id: 'e_01', note: 'src/Card.tsx:4' } });
    await client.callTool({ name: 'mark_failed', arguments: { id: 'e_02', reason: 'class built at runtime' } });

    const held = (await (await fetch(`${origin}/__canvas/api/edits`)).json()) as Edit[];
    expect(held.map((e) => [e.id, e.status, e.note ?? e.reason])).toEqual([
      ['e_01', 'applied', 'src/Card.tsx:4'],
      ['e_02', 'failed', 'class built at runtime'],
    ]);
    const after = JSON.parse(textOf(await client.callTool({ name: 'get_pending_edits', arguments: {} })));
    expect(after.edits).toEqual([]);
    await client.close();
  });

  it('answers unknown or stale ids with an error Claude can act on', async () => {
    const client = await connect();
    const unknown = await client.callTool({ name: 'mark_applied', arguments: { id: 'e_99' } });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toMatch(/get_pending_edits/);
    // e_01 is already applied: applying it again is refused.
    const stale = await client.callTool({ name: 'mark_applied', arguments: { id: 'e_01' } });
    expect(stale.isError).toBe(true);
    await client.close();
  });

  it('serves the project context and a per-edit context as resources', async () => {
    const client = await connect();
    const ctx = await client.readResource({ uri: 'canvas://context' });
    expect(JSON.parse((ctx.contents[0] as { text: string }).text)).toHaveProperty('components');
    const one = await client.readResource({ uri: 'canvas://edits/e_01/context' });
    expect(JSON.parse((one.contents[0] as { text: string }).text)).toMatchObject({
      edit: { id: 'e_01' },
      similarElements: 1,
    });
    await client.close();
  });

  it('resolves a name the shell registered', async () => {
    await fetch(`${origin}/__canvas/api/names`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        names: [
          {
            name: 'Hi · / · Laptop',
            kind: 'element',
            page: '/',
            device: 'Laptop',
            selector: '.header',
            editId: 'e_01',
          },
        ],
      }),
    });
    const client = await connect();
    const hit = JSON.parse(
      textOf(await client.callTool({ name: 'resolve_name', arguments: { name: 'hi · / · laptop' } })),
    );
    expect(hit).toMatchObject({ selector: '.header', edit: { id: 'e_01' } });
    const miss = await client.callTool({ name: 'resolve_name', arguments: { name: 'Pricing' } });
    expect(miss.isError).toBe(true);
    await client.close();
  });

  it('serves the activity log as a resource', async () => {
    const client = await connect();
    const r = await client.readResource({ uri: 'canvas://activity' });
    const events = JSON.parse((r.contents[0] as { text: string }).text);
    expect(
      events.some((e: { event: string; who: { kind: string } }) => e.event === 'applied' && e.who.kind === 'claude'),
    ).toBe(true);
    await client.close();
  });

  it('refuses any request from a browser page, including the proxied app on this origin', async () => {
    const res = await fetch(`${origin}/__canvas/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(403);
  });

  it('forwards a proposed variant to the open canvas, and refuses when none is open', async () => {
    const client = await connect();
    const proposal = {
      screen: '/orders',
      name: 'Roomy',
      changes: [{ selector: '.header', prop: 'padding-top', value: '24px' }],
    };
    const none = await client.callTool({ name: 'propose_variant', arguments: proposal });
    expect(none.isError).toBe(true);
    expect(textOf(none)).toMatch(/not open/);

    // A shell listening on the event stream receives it; an unknown screen is refused with the real ones.
    const ctrl = new AbortController();
    const stream = await fetch(`${origin}/__canvas/api/events`, { signal: ctrl.signal });
    const reader = stream.body?.getReader();
    await fetch(`${origin}/__canvas/api/names`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        names: [{ name: 'Orders · /orders · Laptop', kind: 'screen', page: '/orders', device: 'Laptop' }],
      }),
    });
    const wrong = await client.callTool({ name: 'propose_variant', arguments: { ...proposal, screen: 'Pricing' } });
    expect(wrong.isError).toBe(true);
    expect(textOf(wrong)).toMatch(/Orders · \/orders · Laptop/);
    const ok = await client.callTool({ name: 'propose_variant', arguments: proposal });
    expect(ok.isError).toBeFalsy();
    let seen = '';
    while (reader && !seen.includes('propose-variant')) seen += new TextDecoder().decode((await reader.read()).value);
    expect(seen).toContain('"name":"Roomy"');
    ctrl.abort();
    await client.close();
  });

  it('refuses requests from other sites', async () => {
    const res = await fetch(`${origin}/__canvas/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://evil.example',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(403);
  });
});
