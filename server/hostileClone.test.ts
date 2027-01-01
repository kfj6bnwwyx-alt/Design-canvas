import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freePorts } from '../scripts/packRun.ts';
import { isEdit } from '../src/shared/editParse.ts';
import { type CanvasOptions, type CanvasServer, startCanvas } from './canvas.ts';
import { fetchAsPage } from './fetchAsPage.ts';
import { type HostilePath, hostilePath } from './hostilePath.testing.ts';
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
    const { setting } = await (await fetchAsPage(at)).json();
    expect(setting).toMatchObject({ apart: [], same: [], problem: expect.stringContaining('can’t be read') });
    const body = JSON.stringify({ route: '/orders/:id', as: 'apart' });
    const refused = await fetchAsPage(`${at}/setting`, {
      method: 'POST',
      headers: { origin: new URL(at).origin },
      body,
    });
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
    const list = await (await fetchAsPage(`http://localhost:${port}/__canvas/api/edits`)).json();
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
    // Places written as the canvas writes them, in files it must not write; one out of the project makes it no edit.
    const edits = [edit('e1', 'src/page.html:1:1'), edit('e2', 'page.html:1:1')];
    for (const place of [`${theirs}:1:1`, `${outside}/page.html:1:1`, { file: theirs, line: 1 }])
      expect(isEdit(edit('e3', place))).toBe(false);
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
        await fetchAsPage(`${own}/__canvas/api/edits/${name}`, {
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
    for (const e of [edit('e3', `${theirs}:1:1`), edit('e4', { file: theirs, line: 1 })])
      expect(await post('direct', { edit: e })).toEqual({ error: 'need an edit' });
    // One of its own is still written, whatever file the edit says it's in.
    await fs.writeFile(path.join(root, 'own.html'), text);
    await fs.rm(path.join(root, 'page.html'));
    await fs.rm(path.join(root, 'src'));
    expect(await post('direct', { edit: edits[0] })).toMatchObject({ written: { file: 'own.html' } });
    expect(await fs.readFile(path.join(outside, 'page.html'), 'utf8')).toBe(text);
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('is written nowhere the search would not have it, wherever its pages say an element is', async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-')));
    const list = '<div class="card p-4">';
    const files: Record<string, string> = {
      'package.json': '{}',
      '.gitignore': 'made/',
      'a.html': `${list}one</div>`,
      'b.html': `${list}two</div>`,
      'made/index.html': list,
      'dist/c.html': list,
      'node_modules/p/d.html': list,
      '.hidden/e.html': list,
      'notes.md': list,
      'f.html': '<div class="card p-8">',
      'g.html': `<p>${list}`,
    };
    for (const [file, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await fs.writeFile(path.join(root, file), text);
    }
    const { port } = (await start({ target: 'http://localhost:1/' })).address() as { port: number };
    const own = `http://localhost:${port}`;
    const write = async (source: string) => {
      const element = { source, page: '/', selector: '.card', classes: 'card p-4', text: '', html: list };
      const changes = [{ prop: 'padding-top', from: 'p-4', to: 'p-6' }];
      const edit = { id: 'e1', framework: 'unknown', css: 'tailwind', status: 'pending', element, changes };
      const init = { method: 'POST', headers: { origin: own }, body: JSON.stringify({ edit }) };
      return (await fetchAsPage(`${own}/__canvas/api/edits/direct`, init)).json();
    };
    const lies = Object.keys(files).filter((file) => !['a.html', 'b.html', 'g.html', 'notes.md'].includes(file));
    for (const file of [...lies, 'none.html', '.canvas/board.json'])
      expect(await write(`${file}:1:1`)).toMatchObject({ refused: { reason: 'several' } });
    expect(await write('g.html:1:1')).toMatchObject({ refused: { reason: 'several' } });
    // One the search found, in a file nobody writes.
    expect(await write('notes.md:1:1')).toMatchObject({ refused: { reason: 'file' } });
    for (const [file, text] of Object.entries(files))
      expect(await fs.readFile(path.join(root, file), 'utf8')).toBe(text);
    // What it can do: tell which of the lists found it is.
    expect(await write('b.html:1:1')).toMatchObject({ written: { file: 'b.html', line: 1 } });
    expect(await fs.readFile(path.join(root, 'a.html'), 'utf8')).toBe(files['a.html']);
  });

  it('names no component through a link, nor a file outside the project', async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-clone-')));
    const outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-theirs-')));
    await fs.writeFile(path.join(outside, 'Theirs.tsx'), 'export function Theirs() {}\n');
    await fs.writeFile(path.join(root, 'package.json'), '{}');
    await fs.symlink(outside, path.join(root, 'src'));
    const { port } = (await start({ target: 'http://localhost:1/' })).address() as { port: number };
    const own = `http://localhost:${port}`;
    const theirs = `../${path.basename(outside)}/Theirs.tsx`;
    for (const source of ['src/Theirs.tsx:1:1', `${theirs}:1:1`, `${outside}/Theirs.tsx:1:1`]) {
      const body = JSON.stringify({ classes: '', html: '<div>', text: '', source });
      const init = { method: 'POST', headers: { origin: own }, body };
      const said = await (await fetchAsPage(`${own}/__canvas/api/components/owner`, init)).text();
      expect(JSON.parse(said)).toMatchObject({ kind: 'unknown' });
      expect(said).not.toContain('Theirs');
    }
    await fs.rm(outside, { recursive: true, force: true });
  });
});

/** `canvas` itself, from source, in the project's folder under the PATH npm would give it. */
async function runCanvas(theirs: HostilePath, args: string[], until?: RegExp): Promise<string> {
  const { home: HOME, PATH, project: cwd } = theirs;
  const env = { HOME, PATH, CANVAS_CLAUDE_HOME: HOME, TMPDIR: os.tmpdir() };
  const command = ['--import', import.meta.resolve('tsx'), path.resolve('server/cli.ts'), ...args];
  const child = spawn(process.execPath, command, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (c: Buffer) => {
      said += c;
      if (until?.test(said)) child.kill();
    });
  await new Promise((done) => child.once('close', done));
  return said;
}

/** Each of these starts the canvas, and setup a browser as well. */
const STARTS = { timeout: 60_000 };

describe('a clone that brings programs named as the canvas’s tools', () => {
  let theirs: HostilePath;
  const ports = async () => {
    const free = await freePorts(3);
    return ['--port', '--app-port', '--draft-port'].flatMap((name, i) => [name, String(free[i])]);
  };

  beforeEach(async () => {
    theirs = await hostilePath();
    root = theirs.dir;
  });

  it('has none of them run as a board opens, nor its script', STARTS, async () => {
    const said = await runCanvas(theirs, ['--no-app', '--open', ...(await ports())], /connect Claude Code.*\n\n/s);
    expect(said).toContain('Drafts');
    expect(await theirs.theirs()).toEqual([]);
    // The real ones were, so the PATH wasn't simply empty.
    const ran = (await theirs.ours()).map((line) => line.split(' ')[0]);
    expect(ran).toEqual(expect.arrayContaining(['git', 'claude', 'codex', 'devin']));
    await vi.waitFor(async () => expect((await theirs.ours()).join('\n')).toMatch(/^(?:xdg-)?open http/m));
  });

  it('has none run by canvas with no address, nor its script', STARTS, async () => {
    const said = await runCanvas(theirs, ['--no-open', ...(await ports())], / {2}App {5}http.*\n\n/);
    expect(said).toContain('Start it from the board');
    expect(await theirs.theirs()).toEqual([]);
    expect(await theirs.ours()).toContain('claude --version');
  });

  it('has none run by setup, which asks Claude nothing from the project’s folder', STARTS, async () => {
    const said = await runCanvas(theirs, ['setup', '--all']);
    expect(said).toContain('Claude Code');
    expect(await theirs.theirs()).toEqual([]);
    expect(await theirs.ours()).toEqual(expect.arrayContaining(['claude mcp list', 'gh auth status']));
    expect(await theirs.ours()).toContain(`mcp list in ${theirs.home}`);
  });

  it('is said to be where the only Claude Code is, and which variable names one', STARTS, async () => {
    for (const name of ['claude', 'codex', 'gh']) await fs.rm(path.join(theirs.real, name));
    const said = await runCanvas(theirs, ['setup', '--check', '--all']);
    for (const words of ['Claude Code is only', 'Codex is only', 'The GitHub CLI (gh) is only'])
      expect(said).toContain(words);
    for (const tool of ['CLAUDE', 'CODEX', 'GH']) expect(said).toContain(`CANVAS_${tool}_BIN`);
    expect(said).not.toContain("isn't installed");
    const issues = await runCanvas(theirs, ['issues']);
    expect(issues).toContain('CANVAS_GH_BIN');
    await fs.rm(path.join(theirs.real, 'git'));
    expect(await runCanvas(theirs, ['issues'])).toContain('CANVAS_GIT_BIN');
    const args = ['--no-app', '--no-open', '--agent', 'codex', ...(await ports())];
    expect(await runCanvas(theirs, args)).toContain('CANVAS_CODEX_BIN');
    expect(await theirs.theirs()).toEqual([]);
  });

  it('has none run by a shim that goes by the folder it is started in', STARTS, async () => {
    theirs.PATH = [theirs.shims, theirs.real].join(path.delimiter);
    await runCanvas(theirs, ['--no-app', '--open', ...(await ports())], /connect Claude Code.*\n\n/s);
    await runCanvas(theirs, ['setup', '--all']);
    await runCanvas(theirs, ['issues']);
    expect(await theirs.theirs()).toEqual([]);
    const ran = (await theirs.ours()).map((line) => line.split(' ')[0]);
    expect(ran).toEqual(expect.arrayContaining(['git', 'claude', 'codex', 'devin', 'gh']));
  });

  it('has none run by publish', STARTS, async () => {
    const board = { version: 1, frames: [{ id: 'f1', name: 'A', path: '/', device: 'mobile', x: 0, y: 0 }] };
    await fs.mkdir(path.join(theirs.project, '.canvas'));
    await fs.writeFile(path.join(theirs.project, '.canvas/board.json'), JSON.stringify(board));
    const said = await runCanvas(theirs, ['publish', '--out', path.join(theirs.dir, 'out'), '--yes']);
    expect(await theirs.theirs()).toEqual([]);
    // With no viewer built, it stops before it asks git for the repository.
    const asked = (await theirs.ours()).some((line) => line.endsWith('remote get-url origin'));
    expect(asked).toBe(!said.includes("viewer isn't built"));
  });

  it('has none run by issues', STARTS, async () => {
    const said = await runCanvas(theirs, ['issues']);
    expect(said).toContain('Read 0 issues');
    expect(await theirs.theirs()).toEqual([]);
    expect(await theirs.ours()).toContainEqual(expect.stringMatching(/^gh issue list --repo acme\/site /));
  });
});
