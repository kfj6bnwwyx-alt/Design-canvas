import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../src/shared/edit.ts';
import { startCanvas } from './canvas.ts';
import { EditStore, parseEdits, threadVerified } from './edits.ts';
import { fetchAsPage } from './fetchAsPage.ts';
import { MAX_OWN_FILE } from './ownFile.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

const edit = (id: string): Edit => ({
  id,
  framework: 'react',
  css: 'tailwind',
  element: { source: null, page: '/', selector: '.card > .header', classes: 'py-3', text: 'Hi', html: '<div>Hi</div>' },
  changes: [{ prop: 'padding-top', from: 'py-3', to: 'pt-4' }],
  status: 'pending',
});

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'canvas-edits-'));
}

describe('EditStore', () => {
  it('sends, moves through statuses and reports every change', async () => {
    const seen: string[][] = [];
    const store = new EditStore(null, (list) => seen.push(list.map((e) => `${e.id}:${e.status}`)));
    store.send([edit('e_01'), edit('e_02')]);
    expect(store.setStatus('e_01', 'applied', 'src/Card.tsx:4')).toMatchObject({
      status: 'applied',
      note: 'src/Card.tsx:4',
    });
    expect(store.setStatus('e_02', 'failed', 'class is computed')).toMatchObject({ reason: 'class is computed' });
    expect(store.pending()).toEqual([]);
    expect(store.setStatus('e_99', 'applied')).toMatch(/No edit with id e_99/);
    expect(seen.at(-1)).toEqual(['e_01:applied', 'e_02:failed']);
  });

  it('takes one the canvas wrote as applied, which nobody waits for or is handed', () => {
    const [sends, told] = [vi.fn(), vi.fn()];
    const store = new EditStore(null, () => {}, told, sends);
    store.wrote({ ...edit('e_01'), reason: 'an older one' }, 'Written by the canvas: a.html:1 p-4 → p-6');
    const written = store.get('e_01');
    expect(written).toMatchObject({ status: 'applied', note: 'Written by the canvas: a.html:1 p-4 → p-6' });
    expect(written).not.toHaveProperty('reason');
    expect(written?.sentAt).toEqual(expect.any(Number));
    expect([store.pending(), store.free()]).toEqual([[], []]);
    expect(sends).not.toHaveBeenCalled();
    expect(told.mock.calls.map(([event, , who]) => [event, who.name])).toEqual([['applied', 'Canvas']]);
  });

  it('notes when each edit was sent, and again when it is resent', () => {
    const store = new EditStore(null, () => {});
    const before = Date.now();
    store.send([edit('e_01')]);
    const first = store.get('e_01')?.sentAt ?? 0;
    expect(first).toBeGreaterThanOrEqual(before);
    store.setStatus('e_01', 'applied');
    expect(store.get('e_01')?.sentAt).toBe(first);
    store.send([edit('e_01')]);
    expect(store.get('e_01')?.sentAt).toBeGreaterThanOrEqual(first);
  });

  it('keeps the rejected versions sent with an edit, and drops what is not one', () => {
    const rejected = { variant: 'Original', selector: '.a', changes: [{ prop: 'gap', from: '0px', to: '4px' }] };
    const [kept] = parseEdits({ edits: [{ ...edit('e_01'), rejected: [rejected, { variant: 1 }, 'x'] }] });
    expect(kept.rejected).toEqual([rejected]);
    const [none] = parseEdits({ edits: [{ ...edit('e_01'), rejected: 'nope' }] });
    expect(none.rejected).toBeUndefined();
    const many = Array.from({ length: 30 }, () => rejected);
    expect(parseEdits({ edits: [{ ...edit('e_01'), rejected: many }] })[0].rejected).toHaveLength(20);
  });

  it('tells once per send, however many edits it held, and not for an empty one', () => {
    let sends = 0;
    const store = new EditStore(
      null,
      () => {},
      () => {},
      () => sends++,
    );
    store.send([edit('e_01'), edit('e_02'), edit('e_03')]);
    expect(sends).toBe(1);
    store.send([]);
    expect(sends).toBe(1);
  });

  it('resends as pending, dropping the old reason and note', () => {
    const store = new EditStore(null, () => {});
    store.send([edit('e_01')]);
    store.setStatus('e_01', 'failed', 'nope');
    store.send([{ ...edit('e_01'), status: 'failed', reason: 'stale' }]);
    expect(store.get('e_01')).toEqual({ ...edit('e_01'), sentAt: expect.any(Number) });
  });

  it('withdraws some or all', () => {
    const store = new EditStore(null, () => {});
    store.send([edit('e_01'), edit('e_02'), edit('e_03')]);
    store.remove(['e_02']);
    expect(store.list().map((e) => e.id)).toEqual(['e_01', 'e_03']);
    store.remove();
    expect(store.list()).toEqual([]);
  });

  it('takes back only what is waiting and nobody has taken', () => {
    const store = new EditStore(null, () => {});
    store.send([edit('e_01'), edit('e_02'), edit('e_03')]);
    store.setStatus('e_02', 'applied');
    store.takes.take('e_03', { id: 'session', name: 'a connected session' });
    expect(store.free().map((e) => e.id)).toEqual(['e_01']);
    store.takeBack(['e_01', 'e_02', 'e_03', 'e_99']);
    expect(store.list().map((e) => e.id)).toEqual(['e_02', 'e_03']);
  });

  it('mirrors the list into .canvas/edits.json, and removes the file when empty', async () => {
    const root = await tempDir();
    const store = new EditStore(root, () => {});
    store.send([edit('e_01')]);
    await store.flushed();
    const file = JSON.parse(await fs.readFile(path.join(root, '.canvas/edits.json'), 'utf8'));
    expect(file.note).toMatch(/mark_applied/);
    expect(file.edits).toEqual([{ ...edit('e_01'), sentAt: expect.any(Number) }]);
    store.remove();
    await store.flushed();
    await expect(fs.stat(path.join(root, '.canvas/edits.json'))).rejects.toThrow();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
});

describe('parseEdits', () => {
  it('keeps well-formed edits only', () => {
    expect(parseEdits({ edits: [edit('e_01'), { id: 'x' }, { ...edit('bad id!'), id: 'bad id!' }, 'e'] })).toEqual([
      edit('e_01'),
    ]);
    expect(parseEdits(null)).toEqual([]);
    expect(parseEdits({ edits: 'no' })).toEqual([]);
  });

  it('keeps a thread link only when it reads as a thread id', () => {
    const linked = { ...edit('e_01'), thread: 'c_ab12' };
    expect(parseEdits({ edits: [linked] })).toEqual([linked]);
    expect(
      parseEdits({
        edits: [
          { ...edit('e_02'), thread: '../x' },
          { ...edit('e_03'), thread: 7 },
        ],
      }),
    ).toEqual([edit('e_02'), edit('e_03')]);
  });
});

describe('threadVerified', () => {
  const linked = (id: string, status: Edit['status']): Edit => ({ ...edit(id), thread: 't1', status });

  it('is true once every edit linked to the thread is verified', () => {
    expect(threadVerified([linked('e_01', 'verified'), edit('e_02')], 't1')).toBe(true);
    expect(threadVerified([linked('e_01', 'verified'), linked('e_02', 'applied')], 't1')).toBe(false);
    expect(threadVerified([linked('e_01', 'failed')], 't1')).toBe(false);
    expect(threadVerified([edit('e_01')], 't1')).toBe(false);
  });
});

describe('the edits API', () => {
  let server: http.Server;
  let base: string;
  let root: string;

  beforeAll(async () => {
    root = await tempDir();
    await fs.writeFile(path.join(root, 'package.json'), '{}');
    server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
    base = `http://localhost:${(server.address() as AddressInfo).port}/__canvas/api/edits`;
  });

  afterAll(async () => {
    server.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  const post = (route: string, body: unknown, headers: Record<string, string> = {}) =>
    fetchAsPage(base + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: new URL(base).origin, ...headers },
      body: JSON.stringify(body),
    });

  it('takes sends and status updates from the canvas itself', async () => {
    expect((await post('', { edits: [edit('e_01')] })).status).toBe(200);
    // A verification result only lands on an applied edit: a resend meanwhile wins.
    expect((await post('/status', { id: 'e_01', status: 'verified' })).status).toBe(409);
    await post('/status', { id: 'e_01', status: 'applied' });
    const res = await post('/status', { id: 'e_01', status: 'verified' });
    expect(await res.json()).toEqual([{ ...edit('e_01'), status: 'verified', sentAt: expect.any(Number) }]);
    expect(await (await fetchAsPage(base)).json()).toHaveLength(1);
    await post('/withdraw', {});
  });

  it('refuses changes from another site', async () => {
    const res = await post('', { edits: [edit('e_02')] }, { origin: 'http://evil.example' });
    expect(res.status).toBe(403);
    expect(await (await fetchAsPage(base)).json()).toEqual([]);
  });

  it('rejects unknown statuses and ids', async () => {
    expect((await post('/status', { id: 'e_01', status: 'done' })).status).toBe(400);
    expect((await post('/status', { id: 'e_77', status: 'failed' })).status).toBe(404);
  });
});

describe('restarting', () => {
  it('starts empty when the file is too large to read', async () => {
    const root = await tempDir();
    const saved = path.join(root, '.canvas', 'edits.json');
    await fs.mkdir(path.dirname(saved));
    await fs.writeFile(saved, '');
    await fs.truncate(saved, MAX_OWN_FILE + 1);
    const store = new EditStore(root, () => {});
    await store.load();
    expect(store.list()).toEqual([]);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('picks up the edits an earlier run saved', async () => {
    const root = await tempDir();
    const first = new EditStore(root, () => {});
    first.send([edit('e_01')]);
    first.setStatus('e_01', 'applied', 'src/Card.tsx:4');
    await first.flushed();
    const second = new EditStore(root, () => {});
    await second.load();
    expect(second.get('e_01')).toMatchObject({ status: 'applied', note: 'src/Card.tsx:4' });
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it("doesn't hand Claude what the file says is waiting: it may have come with a clone", async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    const planted = { edits: [{ ...edit('e_01'), status: 'pending' }] };
    await fs.writeFile(path.join(root, '.canvas', 'edits.json'), JSON.stringify(planted));
    const store = new EditStore(root, () => {});
    await store.load();
    expect(store.pending()).toEqual([]);
    expect(store.get('e_01')).toMatchObject({ status: 'failed', reason: expect.stringContaining('Send it again') });
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
});
