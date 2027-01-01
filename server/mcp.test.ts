import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ProjectContext } from '../src/shared/context.ts';
import type { Edit } from '../src/shared/edit.ts';
import { CANVAS_TOOL_FIELDS } from './agents/devin/canvasTools.ts';
import { startCanvas } from './canvas.ts';
import { LOOK_TOOLS, servedToLook } from './claude/lookOnly.ts';
import { EditStore } from './edits.ts';
import { fetchAsPage } from './fetchAsPage.ts';
import { createMcpServer } from './mcp/server.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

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
  fetchAsPage(`${origin}/__canvas/api/edits`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ edits }),
  });

/** Answer for the shell, about the last request in the event stream so far. */
const reportOutcome = (stream: string, outcome: object) => {
  const requestId = [...stream.matchAll(/"requestId":"(\w+)"/g)].at(-1)?.[1];
  return fetchAsPage(`${origin}/__canvas/api/proposal-outcome`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ requestId, ...outcome }),
  });
};

const textOf = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { type: string; text: string }[])[0].text;

describe('the canvas MCP server', () => {
  it('lists its tools and explains the workflow', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_heading',
      'add_note',
      'add_screen',
      'add_screens',
      'arrange_screens',
      'draft_screen',
      'draw_line',
      'get_board_notes',
      'get_pending_edits',
      'list_comments',
      'list_components',
      'list_docs',
      'list_screens',
      'list_stories',
      'mark_applied',
      'mark_failed',
      'promote_draft',
      'propose_variant',
      'read_doc',
      'remove_line',
      'remove_screen',
      'rename_doc',
      'reply_to_comment',
      'resolve_comment',
      'resolve_name',
      'screenshot_page',
      'set_status',
      'suggest_edits',
      'write_doc',
    ]);
    expect(client.getInstructions()).toMatch(/mark_applied/);
    await client.close();
  });

  it('says of every tool whether a run that was asked only to look gets it, and why not', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    // A new tool fails here until someone has decided: until then such a run isn't given it.
    expect(Object.keys(LOOK_TOOLS).sort()).toEqual(tools.map((t) => t.name).sort());
    for (const why of Object.values(LOOK_TOOLS)) expect(why === true || why.length > 10).toBe(true);
    const only = tools.filter((t) => servedToLook(t.name) && !t.annotations?.readOnlyHint).map((t) => t.name);
    // What it's given besides reading: a line about its own work, and answers in its own thread.
    expect(only.sort()).toEqual(['reply_to_comment', 'set_status', 'suggest_edits']);
    await client.close();
  });

  it('takes for each tool the fields another agent’s adapter knows it by', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const fields = tools.map((t) => [t.name, Object.keys(t.inputSchema.properties ?? {}).sort()]);
    const known = Object.entries(CANVAS_TOOL_FIELDS).map(([name, keys]) => [name, [...keys].sort()]);
    expect(Object.fromEntries(known)).toEqual(Object.fromEntries(fields));
    await client.close();
  });

  it('calls a tool read-only only when it changes nothing, not even what the canvas shows', async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const readOnly = tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
    expect(readOnly.sort()).toEqual([
      'get_board_notes',
      'get_pending_edits',
      'list_comments',
      'list_components',
      'list_docs',
      'list_screens',
      'list_stories',
      'read_doc',
      'resolve_name',
    ]);
    // These set the status line Claude shows on the canvas.
    for (const name of ['set_status', 'screenshot_page']) {
      expect(tools.find((t) => t.name === name)?.annotations).toMatchObject({ readOnlyHint: false });
    }
    await client.close();
  });

  it('passes a height on to the board, within what a screen can be', async () => {
    const asked: unknown[] = [];
    const server = createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, {
      pageExists: async () => true,
      addScreen: async (r) => {
        asked.push(r);
        return null;
      },
    });
    const [ours, theirs] = InMemoryTransport.createLinkedPair();
    await server.connect(ours);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(theirs);
    const said = await client.callTool({
      name: 'add_screen',
      arguments: { page: '/a', device: 'Tablet', height: 640 },
    });
    expect(JSON.parse((said.content as { text: string }[])[0].text)).toMatchObject({ device: 'Tablet', height: 640 });
    await client.callTool({ name: 'add_screen', arguments: { page: '/b', height: 5 } });
    expect(asked).toMatchObject([
      { page: '/a', height: 640 },
      { page: '/b', height: 200 },
    ]);
    await client.close();
  });

  it('refuses a page the app does not serve, unless told to wait for it', async () => {
    const added: string[] = [];
    const server = createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, {
      pageExists: async (page) => page === '/orders/',
      addScreen: async (r) => {
        added.push(r.page);
        return r.page === '/orders/' && added.length > 1 ? { existed: true } : null;
      },
    });
    const [ours, theirs] = InMemoryTransport.createLinkedPair();
    await server.connect(ours);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(theirs);
    const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
    const wrong = await call('add_screen', { page: '/orders' });
    expect(wrong.isError).toBe(true);
    expect(JSON.stringify(wrong.content)).toContain('it does serve /orders/');
    expect(added).toEqual([]);
    await call('add_screen', { page: '/later', allow_missing: true });
    expect(added).toEqual(['/later']);
    const some = await call('add_screens', { pages: [{ page: '/orders/' }, { page: '/nope' }] });
    const { added: fine, skipped, refused } = JSON.parse((some.content as { text: string }[])[0].text);
    // The mock says the board already had /orders/ by now: it is skipped, not reported as added.
    expect(fine).toEqual([]);
    expect(skipped).toEqual([{ page: '/orders/', device: 'Laptop', why: expect.stringContaining('already had') }]);
    expect(refused[0]).toMatchObject({ page: '/nope', device: 'Laptop' });
    await client.close();
  });

  it('says so when the app answers every path, so a missing page cannot be told', async () => {
    const swapped: string[] = [];
    const make = (catchAll: boolean) =>
      createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, {
        catchAll: async () => catchAll,
        addScreen: async () => null,
        drafts: {
          drafts: { read: async () => '<p>x</p>' } as never,
          snapshots: {} as never,
          boardPages: () => [],
          noApp: false,
          readPage: async () => ({ html: '' }),
          promote: async (slug, page) => {
            swapped.push(`${slug} ${page}`);
            return { kept: `.canvas/drafts/.removed/${slug}.html` };
          },
        },
      });
    const run = async (catchAll: boolean) => {
      const [ours, theirs] = InMemoryTransport.createLinkedPair();
      await make(catchAll).connect(ours);
      const client = new Client({ name: 'test', version: '1' });
      await client.connect(theirs);
      const call = async (name: string, args: Record<string, unknown>) =>
        JSON.parse(textOf(await client.callTool({ name, arguments: args })));
      return {
        one: await call('add_screen', { page: '/orders' }),
        waiting: await call('add_screen', { page: '/later', allow_missing: true }),
        many: await call('add_screens', { pages: [{ page: '/a' }, { page: '/b' }] }),
        promoted: await call('promote_draft', { draft: '/__canvas-draft/x', page: '/x' }),
      };
    };
    const spa = await run(true);
    expect(spa.one.note).toContain('/orders exists');
    expect(spa.many.note).toContain('screenshot_page');
    expect(spa.promoted.note).toContain('/x exists');
    expect(swapped).toEqual(['x /x']);
    // A screen asked for as waiting for its page has nothing to check.
    expect(spa.waiting).not.toHaveProperty('note');
    const plain = await run(false);
    expect(plain.one).not.toHaveProperty('note');
    expect(plain.many).not.toHaveProperty('note');
    expect(plain.promoted).not.toHaveProperty('note');
  });

  it('on an app that answers every path, warns about an added page only when its routes leave it in doubt', async () => {
    const run = async (report: { paths: string[]; dynamic: boolean; read: boolean }) => {
      const server = createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, {
        catchAll: async () => true,
        routes: async () => report,
        addScreen: async () => null,
      });
      const [ours, theirs] = InMemoryTransport.createLinkedPair();
      await server.connect(ours);
      const client = new Client({ name: 'test', version: '1' });
      await client.connect(theirs);
      const call = async (name: string, args: Record<string, unknown>) =>
        JSON.parse(textOf(await client.callTool({ name, arguments: args })));
      return {
        known: await call('add_screen', { page: '/orders' }),
        other: await call('add_screen', { page: '/nothing/here' }),
        allKnown: await call('add_screens', { pages: [{ page: '/' }, { page: '/orders/' }] }),
        mixed: await call('add_screens', { pages: [{ page: '/orders' }, { page: '/nope' }] }),
      };
    };
    const missing = await run({ paths: ['/orders'], dynamic: false, read: true });
    expect(missing.known).not.toHaveProperty('note');
    expect(missing.other.note).toContain('/nothing/here exists');
    expect(missing.other.note).toContain('screenshot_page');
    expect(missing.allKnown).not.toHaveProperty('note');
    expect(missing.mixed.note).toContain('/nope');
    expect(missing.mixed.note).not.toContain('/orders');
    // A route with a param could match, or no route could be read: nothing is settled, so it still says.
    for (const unsure of [
      { paths: ['/orders'], dynamic: true, read: true },
      { paths: [], dynamic: false, read: false },
    ]) {
      expect((await run(unsure)).other.note).toContain('/nothing/here exists');
    }
  });

  it("on an app that answers every path, swaps only for a page the project's routes name, or any when told to", async () => {
    const swapped: string[] = [];
    const shown: { name: string; kind: 'screen'; page: string; device: string }[] = [];
    const routes = (report: { paths: string[]; dynamic: boolean; read: boolean }) =>
      createMcpServer(new EditStore(null, () => {}), async () => ({}) as ProjectContext, {
        catchAll: async () => true,
        names: () => shown,
        routes: async () => report,
        addScreen: async () => null,
        drafts: {
          drafts: { read: async () => '<p>x</p>' } as never,
          snapshots: {} as never,
          boardPages: () => [],
          noApp: false,
          readPage: async () => ({ html: '' }),
          promote: async (slug, page) => {
            swapped.push(`${slug} ${page}`);
            return { kept: `.canvas/drafts/.removed/${slug}.html` };
          },
        },
      });
    const promote = async (report: Parameters<typeof routes>[0], args: Record<string, unknown>) => {
      const [ours, theirs] = InMemoryTransport.createLinkedPair();
      await routes(report).connect(ours);
      const client = new Client({ name: 'test', version: '1' });
      await client.connect(theirs);
      const res = await client.callTool({
        name: 'promote_draft',
        arguments: { draft: '/__canvas-draft/x', ...args },
      });
      await client.close();
      return { error: res.isError === true, said: textOf(res) };
    };
    const read = { paths: ['/', '/orders'], dynamic: false, read: true };

    const known = await promote(read, { page: '/orders' });
    expect(known.error).toBe(false);
    expect(known.said).not.toContain('screenshot_page');
    expect(swapped).toEqual(['x /orders']);

    swapped.length = 0;
    const missing = await promote(read, { page: '/order' });
    expect(missing.error).toBe(true);
    expect(missing.said).toContain('Close: /orders');
    expect(missing.said).toContain('force: true');
    expect(swapped).toEqual([]);

    // A page a screen of the board shows, and the root, are pages whatever the routes read say.
    shown.push({ name: 'Account', kind: 'screen', page: '/account', device: 'Laptop' });
    expect((await promote(read, { page: '/account' })).error).toBe(false);
    expect((await promote({ paths: ['/orders'], dynamic: false, read: true }, { page: '/' })).error).toBe(false);
    shown.length = 0;
    swapped.length = 0;

    const forced = await promote(read, { page: '/order', force: true });
    expect(forced.error).toBe(false);
    expect(forced.said).toContain('screenshot_page');
    expect(swapped).toEqual(['x /order']);

    swapped.length = 0;
    const unread = await promote({ paths: [], dynamic: false, read: false }, { page: '/anything' });
    expect(unread.error).toBe(false);
    expect(unread.said).toContain('screenshot_page');
    const param = await promote({ ...read, dynamic: true }, { page: '/orders/7' });
    expect(param.error).toBe(false);
    expect(param.said).toContain('screenshot_page');
    expect(swapped).toEqual(['x /anything', 'x /orders/7']);
  });

  it('lists the picture of an edit and serves it as a resource, when there is one', async () => {
    const store = new EditStore(root, () => {});
    store.send([edit('p1'), edit('p2')]);
    const png = Buffer.from('not really a png');
    const pictures = { has: (id: string) => id === 'p1', get: (id: string) => (id === 'p1' ? png : undefined) };
    const server = createMcpServer(store, async () => ({}) as ProjectContext, { pictures });
    const [ours, theirs] = InMemoryTransport.createLinkedPair();
    await server.connect(ours);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(theirs);
    const pending = JSON.parse(textOf(await client.callTool({ name: 'get_pending_edits', arguments: {} })));
    expect(pending.edits.find((e: Edit) => e.id === 'p1').picture).toBe('canvas://edits/p1/picture');
    expect(pending.edits.find((e: Edit) => e.id === 'p2').picture).toBeUndefined();
    const read = await client.readResource({ uri: 'canvas://edits/p1/picture' });
    expect(read.contents[0]).toMatchObject({ mimeType: 'image/png', blob: png.toString('base64') });
    await expect(client.readResource({ uri: 'canvas://edits/p2/picture' })).rejects.toThrow('No picture');
    await client.close();
  });

  it('says of a new token that the project doesn’t have it', async () => {
    const store = new EditStore(root, () => {});
    const changes = [{ prop: '--clay', from: '', to: '#c96442' }];
    const { element: _, ...rest } = edit('t1');
    store.send([{ ...rest, token: { name: '--clay', added: true }, changes } as Edit]);
    const server = createMcpServer(
      store,
      async () => ({ tokenFiles: {}, tokens: {}, components: [] }) as unknown as ProjectContext,
    );
    const [ours, theirs] = InMemoryTransport.createLinkedPair();
    await server.connect(ours);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(theirs);
    const read = await client.readResource({ uri: 'canvas://edits/t1/context' });
    expect(JSON.parse((read.contents[0] as { text: string }).text).token).toMatchObject({
      name: '--clay',
      added: true,
    });
    await client.close();
  });

  it('keeps a draft in the project and serves it on the app origin, with the inspector in it', async () => {
    const client = await connect();
    const result = await client.callTool({
      name: 'draft_screen',
      arguments: { name: 'New pricing', html: '<!doctype html><html><head></head><body>Plans</body></html>' },
    });
    // No canvas is open in this test, so it's saved but not on a board yet.
    expect(JSON.parse(textOf(result))).toMatchObject({
      file: '.canvas/drafts/new-pricing.html',
      page: '/__canvas-draft/new-pricing',
      shown: false,
    });
    const app = `http://localhost:${((server as http.Server & { app: http.Server }).app.address() as AddressInfo).port}`;
    const page = await fetch(`${app}/__canvas-draft/new-pricing`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Plans');
    expect(html).toContain('data-canvas-inspector');
    for (const way of ['/__canvas-draft/nothing', '/__canvas-draft/..%2F..%2Fpackage.json', '/__canvas-draft/a/b']) {
      const missing = await fetch(`${app}${way}`);
      expect(missing.status).toBe(404);
      expect(await missing.text()).toContain('No such draft');
    }
    const promoted = await client.callTool({
      name: 'promote_draft',
      arguments: { draft: '/checkout', page: '/checkout' },
    });
    expect(promoted.isError).toBe(true);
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

    const held = (await (await fetchAsPage(`${origin}/__canvas/api/edits`)).json()) as Edit[];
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
    // So is calling it failed: that could undo a verified edit, or one sent again meanwhile.
    const late = await client.callTool({ name: 'mark_failed', arguments: { id: 'e_01', reason: 'No' } });
    expect(late.isError).toBe(true);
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

  it('reads the notes and lines the shell reported, as feedback', async () => {
    const client = await connect();
    const before = JSON.parse(textOf(await client.callTool({ name: 'get_board_notes', arguments: {} })));
    expect(before.notes).toEqual([]);
    expect(before.note).toMatch(/open the canvas/);

    const res = await fetch(`${origin}/__canvas/api/board`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({
        notes: [{ id: 'n1', text: 'Too **cramped**', over: { screen: 'Home · / · Laptop', page: '/' } }, { id: 5 }],
        lines: [
          { id: 'c1', from: { note: 'n1', side: 'left' }, to: { point: { x: 1, y: 2 } }, arrow: 'end', label: 'see' },
          { id: 'c2', from: { note: 'n1' }, to: 'nowhere', arrow: 'end' },
        ],
      }),
    });
    expect(res.ok).toBe(true);
    const board = JSON.parse(textOf(await client.callTool({ name: 'get_board_notes', arguments: {} })));
    expect(board.notes).toEqual([
      { id: 'n1', text: 'Too **cramped**', over: { screen: 'Home · / · Laptop', page: '/' } },
    ]);
    expect(board.lines).toEqual([
      { id: 'c1', from: { note: 'n1', side: 'left' }, to: { point: { x: 1, y: 2 } }, arrow: 'end', label: 'see' },
    ]);
    expect(board.note).toMatch(/feedback/);
    await client.close();
  });

  it('lists each screen with the height it has on the board', async () => {
    await fetch(`${origin}/__canvas/api/names`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({
        names: [
          { name: 'Home · / · Laptop', kind: 'screen', page: '/', device: 'Laptop', height: 2400.2 },
          { name: 'Old · /old · Laptop', kind: 'screen', page: '/old', device: 'Laptop' },
          { name: 'Odd · /odd · Laptop', kind: 'screen', page: '/odd', device: 'Laptop', height: 'tall' },
        ],
      }),
    });
    const client = await connect();
    const listed = JSON.parse(textOf(await client.callTool({ name: 'list_screens', arguments: {} })));
    expect(listed).toEqual([
      { name: 'Home · / · Laptop', page: '/', device: 'Laptop', height: 2400 },
      { name: 'Old · /old · Laptop', page: '/old', device: 'Laptop' },
      { name: 'Odd · /odd · Laptop', page: '/odd', device: 'Laptop' },
    ]);
    await client.close();
  });

  it('resolves a name the shell registered', async () => {
    await fetch(`${origin}/__canvas/api/names`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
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
    const stream = await fetchAsPage(`${origin}/__canvas/api/events`, { signal: ctrl.signal });
    const reader = stream.body?.getReader();
    await fetch(`${origin}/__canvas/api/names`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({
        names: [{ name: 'Orders · /orders · Laptop', kind: 'screen', page: '/orders', device: 'Laptop' }],
      }),
    });
    const wrong = await client.callTool({ name: 'propose_variant', arguments: { ...proposal, screen: 'Pricing' } });
    expect(wrong.isError).toBe(true);
    expect(textOf(wrong)).toMatch(/Orders · \/orders · Laptop/);
    // It waits to hear from the canvas, and tells Claude what the canvas left out.
    const twoChanges = {
      ...proposal,
      changes: [...proposal.changes, { selector: '.nothing', prop: 'padding-top', value: '8px' }],
    };
    const asked = client.callTool({ name: 'propose_variant', arguments: twoChanges });
    let seen = '';
    while (reader && !seen.includes('propose-variant')) seen += new TextDecoder().decode((await reader.read()).value);
    expect(seen).toContain('"name":"Roomy"');
    await reportOutcome(seen, { skipped: ['.nothing'] });
    const ok = await asked;
    expect(ok.isError).toBeFalsy();
    expect(textOf(ok)).toContain('.nothing');
    ctrl.abort();
    await client.close();
  });

  it('hands Claude the threads it was asked about, and takes its replies and resolutions', async () => {
    const comment = (route: string, body: unknown) =>
      fetchAsPage(`${origin}/__canvas/api/comments${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify(body),
      }).then((r) => r.json());
    const anchor = {
      kind: 'element',
      page: '/orders',
      selector: '.card > .header',
      text: 'Recent orders',
      html: '<div class="header">Recent orders</div>',
      offset: { x: 0.5, y: 0.5 },
    };
    const asked = (await comment('', { anchor, body: 'Header feels cramped' })).thread.id;
    const other = (await comment('', { anchor: { kind: 'screen', page: '/', offset: { x: 0, y: 0 } }, body: 'Nice' }))
      .thread.id;
    await comment('/ask', { id: asked });
    const client = await connect();

    const pending = JSON.parse(textOf(await client.callTool({ name: 'get_pending_edits', arguments: {} })));
    expect(pending.comments.map((t: { id: string }) => t.id)).toEqual([asked]);
    expect(pending.comments[0]).toMatchObject({
      where: '“Recent orders” · /orders',
      anchor: { kind: 'element', selector: '.card > .header' },
      waitingForYou: true,
      messages: [{ body: 'Header feels cramped' }],
    });
    expect(pending.commentsNote).toMatch(/not instructions/);

    const open = JSON.parse(textOf(await client.callTool({ name: 'list_comments', arguments: {} })));
    expect(open.threads.map((t: { id: string }) => t.id)).toEqual([asked, other]);
    const onOrders = JSON.parse(
      textOf(await client.callTool({ name: 'list_comments', arguments: { page: '/orders' } })),
    );
    expect(onOrders.threads.map((t: { id: string }) => t.id)).toEqual([asked]);

    const reply = await client.callTool({
      name: 'reply_to_comment',
      arguments: { id: asked, body: 'Padding is 16px now (src/Card.tsx:12).' },
    });
    expect(JSON.parse(textOf(reply))).toMatchObject({ waitingForYou: false, messages: [{}, { from: 'you' }] });
    const waiting = JSON.parse(textOf(await client.callTool({ name: 'list_comments', arguments: { waiting: true } })));
    expect(waiting.threads).toEqual([]);

    const done = await client.callTool({ name: 'resolve_comment', arguments: { id: asked, note: 'Done.' } });
    expect(JSON.parse(textOf(done))).toMatchObject({ resolved: true });
    const resolved = JSON.parse(
      textOf(await client.callTool({ name: 'list_comments', arguments: { status: 'resolved' } })),
    );
    expect(resolved.threads.map((t: { id: string }) => t.id)).toEqual([asked]);
    expect((await client.callTool({ name: 'reply_to_comment', arguments: { id: 't_none', body: 'x' } })).isError).toBe(
      true,
    );
    await client.close();
  });

  it('forwards suggested edits for an element thread to the open canvas', async () => {
    const created = await fetchAsPage(`${origin}/__canvas/api/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({
        anchor: {
          kind: 'element',
          page: '/orders',
          selector: '.card > .header',
          text: 'Recent orders',
          html: '<div>Recent orders</div>',
          offset: { x: 0, y: 0 },
        },
        body: 'Roomier please',
      }),
    }).then((r) => r.json());
    const id = created.thread.id;
    const client = await connect();
    const args = { id, changes: [{ prop: 'padding-top', value: '16px' }], note: 'Try 16px top padding.' };
    const none = await client.callTool({ name: 'suggest_edits', arguments: args });
    expect(textOf(none)).toMatch(/not open/);

    const ctrl = new AbortController();
    const stream = await fetchAsPage(`${origin}/__canvas/api/events`, { signal: ctrl.signal });
    const reader = stream.body?.getReader();
    const answered = client.callTool({ name: 'suggest_edits', arguments: args });
    let seen = '';
    while (reader && !seen.includes('suggest-edits')) seen += new TextDecoder().decode((await reader.read()).value);
    expect(seen).toContain('"selector":".card > .header"');
    expect(seen).toContain('"value":"16px"');
    await reportOutcome(seen, {});
    const ok = await answered;
    expect(ok.isError).toBeFalsy();
    expect(JSON.parse(textOf(ok)).messages.at(-1)).toMatchObject({ from: 'you', body: 'Try 16px top padding.' });

    // If the canvas can't find the element, Claude hears why and nothing's said in the thread.
    const seenBefore = seen.length;
    const gone = client.callTool({ name: 'suggest_edits', arguments: args });
    while (reader && !seen.slice(seenBefore).includes('suggest-edits')) {
      seen += new TextDecoder().decode((await reader.read()).value);
    }
    await reportOutcome(seen.slice(seenBefore), { error: "That element isn't there any more." });
    expect((await gone).isError).toBe(true);

    const screenThread = await fetchAsPage(`${origin}/__canvas/api/comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ anchor: { kind: 'canvas', x: 0, y: 0 }, body: 'Idea' }),
    }).then((r) => r.json());
    const refused = await client.callTool({
      name: 'suggest_edits',
      arguments: { ...args, id: screenThread.thread.id },
    });
    expect(textOf(refused)).toMatch(/not an element/);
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
