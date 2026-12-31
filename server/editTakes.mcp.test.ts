// A run started from the board and a connected session, on a real canvas: one of them gets each sent edit.
import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import { startCanvas } from './canvas.ts';
import { fetchAsPage } from './fetchAsPage.ts';

vi.setConfig({ testTimeout: 30_000 });

const fake = fileURLToPath(new URL('../fixtures/fake-claude.mjs', import.meta.url));

const edit = (id: string, text: string): Edit => ({
  id,
  framework: 'react',
  css: 'tailwind',
  element: { source: null, page: '/', selector: '.header', classes: 'py-3', text, html: `<div>${text}</div>` },
  changes: [{ prop: 'padding-top', from: 'py-3', to: 'pt-4' }],
  status: 'pending',
});

let server: http.Server;
let origin: string;
let root: string;

beforeAll(async () => {
  vi.stubEnv('CANVAS_FAKE_TAKES', '1');
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-takes-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root, claudeBin: fake });
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  server.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const post = (route: string, body: unknown) =>
  fetchAsPage(`${origin}/__canvas/api/${route}`, {
    method: 'POST',
    // The page's own origin: an approval is taken from nowhere else, and only with its key.
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(body),
  });

/** The turns of the board's conversation, as a tab that connects is told them. */
async function turns(): Promise<{ status: string; text: string }[]> {
  const state = await claudeState();
  return state.turns.map((t) => ({ status: t.status, text: JSON.stringify(t) }));
}

const approvalIds = async () => (await claudeState()).approvals.map((a) => a.id);

async function claudeState(): Promise<{ turns: { status: string }[]; approvals: { id: string }[] }> {
  const stop = new AbortController();
  const res = await fetch(`${origin}/__canvas/api/events`, { signal: stop.signal });
  const reader = (res.body as ReadableStream<Uint8Array>).getReader();
  let seen = '';
  while (!/event: claude\ndata: .*\n\n/.test(seen)) seen += new TextDecoder().decode((await reader.read()).value);
  stop.abort();
  return JSON.parse(/event: claude\ndata: (.*)/.exec(seen)?.[1] ?? '{}');
}

async function connect() {
  const client = new Client({ name: 'session', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${origin}/__canvas/mcp`)));
  return async (name: string, args: object = {}) => {
    const r = await client.callTool({ name, arguments: args as Record<string, unknown> });
    return { error: !!r.isError, text: (r.content as { text: string }[])[0].text };
  };
}

const pending = async (call: Awaited<ReturnType<typeof connect>>) => {
  const data = JSON.parse((await call('get_pending_edits')).text);
  return { edits: data.edits.map((e: Edit) => e.id), taken: (data.taken ?? []).map((t: { id: string }) => t.id) };
};

/** A run is a process of its own, which takes seconds to start and to go on a busy machine. */
const RUN = { timeout: 20_000 };

const allRunsOver = () =>
  vi.waitFor(
    async () => expect((await turns()).every((t) => !['queued', 'running'].includes(t.status))).toBe(true),
    RUN,
  );

/** The run a send starts has said what it was given. */
const runSaid = (words: string) => vi.waitFor(async () => expect((await turns()).at(-1)?.text).toContain(words), RUN);

/** A thread asked of Claude by a person, as the panel does it. */
async function askThread(body: string): Promise<string> {
  const made = await post('comments', { anchor: { kind: 'canvas', x: 0, y: 0 }, body: `@Claude ${body}` });
  return (await made.json()).thread.id;
}

const pendingThreads = async (call: Awaited<ReturnType<typeof connect>>) => {
  const data = JSON.parse((await call('get_pending_edits')).text);
  return {
    threads: data.comments.map((t: { id: string }) => t.id),
    taken: (data.takenComments ?? []).map((t: { id: string }) => t.id),
  };
};

describe('a thread asked of Claude', () => {
  it('is the run’s from the start, and the session’s once the run is stopped', async () => {
    const session = await connect();
    const id = await askThread('hold the thread');
    await runSaid('Working on it');
    expect(await pendingThreads(session)).toEqual({ threads: [], taken: [id] });
    const refused = await session('reply_to_comment', { id, body: 'Mine' });
    expect(refused).toMatchObject({ error: true, text: expect.stringContaining('the run started from the board') });
    await post('claude/stop', {});
    await allRunsOver();
  });

  it('is not run for while a session has it, and stays asked', async () => {
    const session = await connect();
    const first = await askThread('change the source');
    await vi.waitFor(async () => expect((await approvalIds()).length).toBe(1), RUN);
    const waiting = await askThread('a second one');
    // The second is queued behind the first: the session takes it before the board gets to it.
    expect(await pendingThreads(session)).toEqual({ threads: [waiting], taken: [first] });
    await post('claude/approve', { id: (await approvalIds())[0], behavior: 'allow' });
    await allRunsOver();
    expect((await turns()).at(-1)?.text).toContain('A connected session is answering this thread');
    const list = await (await fetch(`${origin}/__canvas/api/comments`)).json();
    const stillAsked = list.threads.find((t: { id: string }) => t.id === waiting);
    expect(stillAsked.askedClaude).toBeDefined();
    expect((await session('reply_to_comment', { id: waiting, body: 'Done' })).error).toBe(false);
  });
});

describe('a run from the board and a connected session', () => {
  it('gives an edit to the run that asks first, and frees it if the run ends without applying it', async () => {
    const session = await connect();
    await post('edits', { edits: [edit('e_hold', 'hold the run')] });
    await runSaid('got e_hold');
    expect(await pending(session)).toEqual({ edits: [], taken: ['e_hold'] });
    const refused = await session('mark_applied', { id: 'e_hold' });
    expect(refused).toMatchObject({ error: true, text: expect.stringContaining('the run started from the board') });
    await post('claude/stop', {});
    // Free once the run's process has gone, which is a moment after Stop; asking while it's held takes nothing.
    await vi.waitFor(async () => expect(await pending(session)).toEqual({ edits: ['e_hold'], taken: [] }), RUN);
    // Now the session has it: the next run is told so, and so is a second session.
    const second = await connect();
    expect(await pending(second)).toEqual({ edits: [], taken: ['e_hold'] });
    expect(await pending(session)).toEqual({ edits: ['e_hold'], taken: [] });
    await post('edits/withdraw', {});
  });

  it('gives a session that reconnected what it had taken, when it says which it was', async () => {
    const first = await connect();
    await post('edits', { edits: [edit('e_back', 'plain')] });
    await allRunsOver();
    const got = JSON.parse((await first('get_pending_edits')).text);
    expect(got.holder).toEqual(expect.any(String));
    const again = await connect();
    const blind = await again('get_pending_edits');
    expect(JSON.parse(blind.text).taken[0].by).toBe('a connected session');
    const back = JSON.parse((await again('get_pending_edits', { holder: got.holder })).text);
    expect(back.edits.map((e: Edit) => e.id)).toEqual(['e_back']);
    expect(back.taken).toBeUndefined();
    expect((await again('mark_applied', { id: 'e_back' })).error).toBe(false);
    await post('edits/withdraw', {});
  });

  it('frees it when it is sent again', async () => {
    const [first, second] = [await connect(), await connect()];
    await post('edits', { edits: [edit('e_again', 'plain')] });
    await allRunsOver();
    expect(await pending(first)).toEqual({ edits: ['e_again'], taken: [] });
    expect(await pending(second)).toEqual({ edits: [], taken: ['e_again'] });
    await post('edits', { edits: [edit('e_again', 'plain')] });
    await allRunsOver();
    expect(await pending(second)).toEqual({ edits: ['e_again'], taken: [] });
    await post('edits/withdraw', {});
  });
});
