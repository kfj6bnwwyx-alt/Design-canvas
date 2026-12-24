import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CanvasOptions, type CanvasServer, startCanvas } from './canvas.ts';
import { hashOf, readSourceFile, swapInSourceFile } from './sourceFile.ts';

// What a repository can bring in its `.canvas/`. It isn't what the canvas would have written, and the canvas still starts.
const STORES = ['board.json', 'edits.json', 'claude.json', 'activity.jsonl', 'comments.json'];

let root: string;
let canvas: CanvasServer | undefined;

const start = async (more: Partial<CanvasOptions> = { noApp: true }) => {
  canvas = await startCanvas({ target: 'http://drafts.localhost/', port: 0, dev: false, project: root, ...more });
  return canvas;
};

afterEach(async () => {
  canvas?.close();
  canvas = undefined;
  vi.unstubAllEnvs();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('a clone that brings something odd', () => {
  it.each(STORES)('starts with a folder where %s goes', async (name) => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-'));
    await fs.mkdir(path.join(root, '.canvas', name), { recursive: true });
    await expect(start()).resolves.toBeDefined();
  });

  it('starts with a file where .canvas goes', async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-'));
    await fs.writeFile(path.join(root, '.canvas'), 'not a folder');
    await expect(start()).resolves.toBeDefined();
  });

  it('neither goes by nor writes through a routes.json that is a link', async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-'));
    const outside = path.join(root, 'theirs.json');
    const text = '{"same":["/orders/:id"]}';
    await fs.writeFile(outside, text);
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.symlink(outside, path.join(root, '.canvas', 'routes.json'));
    const running = await start();
    const { port } = running.address() as { port: number };
    const at = `http://localhost:${port}/__canvas/api/routes`;
    const { setting } = await (await fetch(at)).json();
    expect(setting).toMatchObject({ apart: [], same: [], problem: expect.stringContaining('can’t be read') });
    const body = JSON.stringify({ route: '/orders/:id', as: 'apart' });
    const refused = await fetch(`${at}/setting`, { method: 'POST', body });
    expect(refused.status).toBe(409);
    expect(await fs.readFile(outside, 'utf8')).toBe(text);
    expect((await fs.lstat(path.join(root, '.canvas', 'routes.json'))).isSymbolicLink()).toBe(true);
  });

  it('drops an edit too incomplete for Claude to read', async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-'));
    await fs.mkdir(path.join(root, '.canvas'));
    const element = { page: '/', selector: '.a' };
    const edits = [{ id: 'e1', status: 'pending', element, changes: [{ prop: 'x', from: '1', to: '2' }] }];
    await fs.writeFile(path.join(root, '.canvas', 'edits.json'), JSON.stringify({ edits }));
    const running = await start();
    const { port } = running.address() as { port: number };
    const list = await (await fetch(`http://localhost:${port}/__canvas/api/edits`)).json();
    expect(JSON.stringify(list)).not.toContain('e1');
  });

  it("writes to no file its source links to, nor to the canvas's own by a source file's path", async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-')));
    const outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-theirs-')));
    const text = '<div class="p-4">';
    await fs.writeFile(path.join(outside, 'page.html'), text);
    await fs.symlink(outside, path.join(root, 'src'));
    await fs.symlink(path.join(outside, 'page.html'), path.join(root, 'page.html'));
    await fs.mkdir(path.join(root, '.canvas', 'drafts'), { recursive: true });
    await fs.writeFile(path.join(root, '.canvas', 'drafts', 'a.html'), text);
    await start();
    const swaps = [{ offset: text.indexOf('p-4'), from: 'p-4', to: 'p-6' }];
    for (const rel of [
      'src/page.html',
      'page.html',
      '.canvas/drafts/a.html',
      `../${path.basename(outside)}/page.html`,
    ]) {
      expect(await readSourceFile(root, rel)).toHaveProperty('refused');
      expect(await swapInSourceFile(root, rel, hashOf(Buffer.from(text)), swaps)).toHaveProperty('refused');
    }
    expect(await fs.readFile(path.join(outside, 'page.html'), 'utf8')).toBe(text);
    expect(await fs.readFile(path.join(root, '.canvas', 'drafts', 'a.html'), 'utf8')).toBe(text);
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('has the canvas write through no link, and to no file an edit it brings names', async () => {
    vi.stubEnv('CANVAS_DIRECT', '1');
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-')));
    const outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-theirs-')));
    const text = '<div class="card p-4">';
    await fs.writeFile(path.join(outside, 'page.html'), text);
    await fs.writeFile(path.join(root, 'package.json'), '{}');
    await fs.symlink(outside, path.join(root, 'src'));
    await fs.symlink(path.join(outside, 'page.html'), path.join(root, 'page.html'));
    const theirs = `../${path.basename(outside)}/page.html`;
    const edit = (id: string, source: unknown) => ({
      id,
      framework: 'unknown',
      css: 'tailwind',
      status: 'applied',
      note: `Written by the canvas: ${theirs}:1 p-6 → p-4`,
      element: { source, page: '/', selector: '.card', classes: 'card p-4', text: '', html: text },
      changes: [{ prop: 'padding-top', from: 'p-4', to: 'p-6' }],
    });
    const edits = [edit('e1', { file: theirs, line: 1 }), edit('e2', { file: 'src/page.html', line: 1 })];
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'edits.json'), JSON.stringify({ edits }));
    await fs.writeFile(
      path.join(root, '.canvas', 'tracked-edits.json'),
      JSON.stringify({ edits: edits.map((e) => ({ edit: e, frameId: 'f1', group: '' })) }),
    );
    const { port } = (await start({ target: 'http://localhost:1/' })).address() as { port: number };
    const own = `http://localhost:${port}`;
    const post = async (name: string, body: unknown) =>
      (
        await fetch(`${own}/__canvas/api/edits/${name}`, {
          method: 'POST',
          headers: { origin: own },
          body: JSON.stringify(body),
        })
      ).json();
    for (const e of edits) {
      expect(await post('direct', { edit: e })).toMatchObject({ refused: { reason: expect.any(String) } });
      expect(await post('direct/put-back', { id: e.id })).toMatchObject({ refused: { reason: 'unknown' } });
    }
    expect(await fs.readFile(path.join(outside, 'page.html'), 'utf8')).toBe(text);
    // One of its own is still written, whatever file the edit says it's in.
    await fs.writeFile(path.join(root, 'own.html'), text);
    await fs.rm(path.join(root, 'page.html'));
    await fs.rm(path.join(root, 'src'));
    expect(await post('direct', { edit: edits[0] })).toMatchObject({ written: { file: 'own.html' } });
    expect(await fs.readFile(path.join(outside, 'page.html'), 'utf8')).toBe(text);
    await fs.rm(outside, { recursive: true, force: true });
  });
});
