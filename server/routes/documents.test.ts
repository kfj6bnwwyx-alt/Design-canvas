import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_DOC } from '../../src/shared/docs.ts';
import { projectKey, startCanvas } from '../canvas.ts';
import { fetchAsPage } from '../fetchAsPage.ts';

let server: http.Server;
let origin: string;
let root: string;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-docroutes-'));
  await fs.writeFile(path.join(root, 'package.json'), '{}');
  server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root, noApp: true });
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const ask = (where: string, method = 'GET', body?: unknown) =>
  fetchAsPage(`${origin}/__canvas/api/${where}`, {
    method,
    headers: { origin, 'content-type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

describe('the document routes', () => {
  it('creates, lists, reads and replaces documents', async () => {
    const made = await (await ask('docs', 'POST', { title: 'Brief' })).json();
    expect(made).toMatchObject({ slug: 'brief', title: 'Brief' });
    const put = await ask('docs/brief', 'PUT', { text: '# Brief\n\nNew' });
    expect(put.status).toBe(200);
    expect(await (await ask('docs/brief')).json()).toMatchObject({ slug: 'brief', text: '# Brief\n\nNew' });
    expect((await (await ask('docs')).json()).docs.map((d: { slug: string }) => d.slug)).toEqual(['brief']);
  });

  it('gives a card request to the first claim and to no other', async () => {
    const res = await ask('doc-cards/claim', 'POST', { ids: ['nothing-asked', 7] });
    expect(await res.json()).toEqual({ won: [] });
    expect((await ask('doc-cards/claim', 'POST', { ids: 'x' })).status).toBe(200);
  });

  it('renames a document after its title', async () => {
    await ask('docs', 'POST', {});
    const res = await ask('docs/untitled/rename', 'POST', { title: 'Pricing brief' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ slug: 'pricing-brief' });
    expect((await ask('docs/untitled')).status).toBe(404);
    expect((await ask('docs/nothing/rename', 'POST', { title: 'X' })).status).toBe(404);
    expect((await ask('docs/pricing-brief/rename', 'POST', {})).status).toBe(400);
  });

  it('copies a document into a file of its own', async () => {
    await ask('docs/pricing-brief', 'PUT', { text: '---\ntitle: Pricing brief\n---\n\nWords' });
    const res = await ask('docs', 'POST', { copyOf: 'pricing-brief', hidden: true });
    expect(await res.json()).toMatchObject({
      slug: 'pricing-brief-copy',
      text: '---\ntitle: Pricing brief (copy)\n---\n\nWords',
    });
    expect((await ask('docs', 'POST', { copyOf: 'nothing' })).status).toBe(404);
  });

  it('writes the typing a rename carries, and refuses text that is not text', async () => {
    await ask('docs', 'POST', {});
    const bad = await ask('docs/untitled/rename', 'POST', { title: 'Plan', text: 5 });
    expect(bad.status).toBe(400);
    const res = await ask('docs/untitled/rename', 'POST', { title: 'Plan', text: '---\ntitle: Plan\n---\n\nHi' });
    expect(await res.json()).toMatchObject({ slug: 'plan', text: expect.stringContaining('Hi') });
  });

  it('answers 404, 400 and 413 for what it cannot do', async () => {
    expect((await ask('docs/missing')).status).toBe(404);
    expect((await ask('docs/..%2Fboard')).status).toBe(400);
    expect((await ask('docs/%E0%A4%A')).status).toBe(400);
    expect((await ask('docs/brief', 'PUT', { html: 'x' })).status).toBe(400);
    expect((await ask('docs/big', 'PUT', { text: 'x'.repeat(MAX_DOC + 1) })).status).toBe(413);
    expect((await ask('docs/brief', 'DELETE')).status).toBe(405);
  });

  it('makes a document holding a whole text', async () => {
    const made = await (await ask('docs', 'POST', { title: 'Kept', text: '# Kept\n\nTyping' })).json();
    expect(made).toMatchObject({ slug: 'kept', text: '# Kept\n\nTyping' });
  });

  it('replaces only a document that is there: a PUT to a renamed one is a 404 and makes nothing', async () => {
    await ask('docs', 'POST', {});
    await ask('docs/untitled/rename', 'POST', { title: 'Moved away' });
    const res = await ask('docs/untitled', 'PUT', { text: 'From a tab that missed the rename' });
    expect(res.status).toBe(404);
    expect((await ask('docs/untitled')).status).toBe(404);
    await expect(fs.access(path.join(root, '.canvas', 'docs', 'untitled.md'))).rejects.toThrow();
  });

  it('moves a hidden card on the saved board with the rename, and a save built before it follows', async () => {
    await ask('docs', 'POST', {});
    const card = { id: 'd1', x: 0, y: 0, slug: 'untitled', width: 320, hiddenFromAI: true };
    const frames = [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }];
    const stale = { version: 2, frames, notes: [], connectors: [], docs: [card] };
    expect((await ask('board/saved', 'POST', stale)).status).toBe(200);
    const { savedAt } = await (await ask('board/saved')).json();
    await ask('docs/untitled/rename', 'POST', { title: 'Hidden plan' });
    const saved = await (await ask('board/saved')).json();
    expect(saved.docs[0]).toMatchObject({ slug: 'hidden-plan', hiddenFromAI: true });
    // Not a save of its own: a tab holding a change on top of the last save can still send it.
    expect(saved.savedAt).toBe(savedAt);
    // A tab's save that left before it heard of the rename still says the old name: the saved one is kept, and the
    // answer tells the tab so it can follow.
    const answer = await (await ask('board/saved', 'POST', stale)).json();
    expect(answer.docSlugs).toEqual({ d1: 'hidden-plan' });
    expect((await (await ask('board/saved')).json()).docs[0].slug).toBe('hidden-plan');
  });

  it('keeps a hidden document hidden when a file of its old name is made and a tab that missed the rename saves', async () => {
    await ask('docs', 'POST', { title: 'Brief' });
    await ask('docs/brief', 'PUT', { text: '# Brief\n\nSECRET' });
    const card = { id: 'b1', x: 0, y: 0, slug: 'brief', width: 320, hiddenFromAI: true };
    const frames = [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }];
    const stale = { version: 2, frames, notes: [], connectors: [], docs: [card] };
    await ask('board/saved', 'POST', stale);
    expect((await (await ask('docs/brief/rename', 'POST', { title: 'Brief v2' })).json()).slug).toBe('brief-v2');
    expect((await (await ask('docs', 'POST', { title: 'Brief' })).json()).slug).toBe('brief');
    await ask('board/saved', 'POST', stale);
    const saved = await (await ask('board/saved')).json();
    expect(saved.docs.find((d: { id: string }) => d.id === 'b1')).toMatchObject({
      slug: 'brief-v2',
      hiddenFromAI: true,
    });
  });

  it('moves the cards of a document gone elsewhere to the new one its typing is saved as', async () => {
    const card = { id: 'g1', x: 0, y: 0, slug: 'vanished', width: 320 };
    const frames = [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }];
    await ask('board/saved', 'POST', { version: 2, frames, notes: [], connectors: [], docs: [card] });
    const made = await (await ask('docs', 'POST', { title: 'Rescued', text: 'Typing', replaces: 'vanished' })).json();
    const saved = await (await ask('board/saved')).json();
    expect(saved.docs.find((d: { id: string }) => d.id === 'g1').slug).toBe(made.slug);
  });

  it('keeps a hidden card hidden, and put back, when a tab that missed the save sends its board', async () => {
    await ask('docs', 'POST', { title: 'Hush' });
    const frames = [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }];
    const board = (hidden: boolean, docs = true) => ({
      version: 2,
      frames,
      notes: [],
      connectors: [],
      docs: docs ? [{ id: 'h1', x: 0, y: 0, slug: 'hush', width: 320, ...(hidden && { hiddenFromAI: true }) }] : [],
    });
    const first = (await (await ask('board/saved', 'POST', board(false))).json()).savedAt;
    // Both tabs opened at the first save. Tab A hides the card.
    const a = (await (await ask('board/saved', 'POST', { ...board(true), base: first })).json()).savedAt;
    // Tab B, still on the first save, is held back with the newer stamp: nothing is written.
    const held = await ask('board/saved', 'POST', { ...board(false), base: first });
    expect([held.status, await held.json()]).toEqual([409, { conflict: true, savedAt: a }]);
    expect((await (await ask('board/saved')).json()).docs[0]).toMatchObject({ hiddenFromAI: true });
    // Once B chooses to keep its board, its change without the flag is kept hidden, and B is told.
    const b = await (await ask('board/saved', 'POST', { ...board(false), base: first, force: true })).json();
    expect(b.kept).toEqual({ hidden: ['h1'], docs: [], notes: [], connectors: [] });
    let saved = await (await ask('board/saved')).json();
    expect(saved.docs[0]).toMatchObject({ id: 'h1', hiddenFromAI: true });
    expect(saved).not.toHaveProperty('base');
    expect(saved).not.toHaveProperty('force');
    // B's board said what the file says once the hide was kept, so the stamp stayed: B is still on the first save,
    // and stale again, takes the card off: it's put back.
    const gone = await (await ask('board/saved', 'POST', { ...board(false, false), base: first, force: true })).json();
    expect(gone.kept.docs).toHaveLength(1);
    saved = await (await ask('board/saved')).json();
    expect(saved.docs[0]).toMatchObject({ id: 'h1', hiddenFromAI: true });
    // A tab up to date un-hides it, and that holds.
    await ask('board/saved', 'POST', { ...board(false), base: saved.savedAt });
    expect((await (await ask('board/saved')).json()).docs[0].hiddenFromAI).toBeUndefined();
    // A stale tab that saw it hidden and un-hid it says so, and that holds first time; one that says nothing doesn't.
    const current = (await (await ask('board/saved')).json()).savedAt;
    await ask('board/saved', 'POST', { ...board(true), base: current });
    const quiet = await (await ask('board/saved', 'POST', { ...board(false), base: first, force: true })).json();
    expect(quiet.kept.hidden).toEqual(['h1']);
    await ask('board/saved', 'POST', { ...board(false), base: first, force: true, unhid: ['h1'] });
    expect((await (await ask('board/saved')).json()).docs[0].hiddenFromAI).toBeUndefined();
  });

  it('says which project this is, by an id from its folder, the same each time it is asked', async () => {
    const config = await (await fetchAsPage(`${origin}/__canvas/api/config`, { headers: { origin } })).json();
    expect(config.project).toMatch(/^[0-9a-f]{16}$/);
    const again = await (await fetchAsPage(`${origin}/__canvas/api/config`, { headers: { origin } })).json();
    expect(again.project).toBe(config.project);
    expect(projectKey('/some/other/project')).not.toBe(config.project);
    expect(projectKey(await fs.realpath(root))).toBe(config.project);
  });

  it('refuses another origin', async () => {
    const res = await fetch(`${origin}/__canvas/api/docs`, { headers: { origin: 'http://evil.test' } });
    expect(res.status).toBe(403);
  });
});
