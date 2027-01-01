import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import { BoardFile } from './board.ts';
import { startCanvas } from './canvas.ts';
import { fetchAsPage } from './fetchAsPage.ts';
import { MAX_OWN_FILE } from './ownFile.ts';

/** Run as a file is about to be moved aside: what another program does in that instant. */
const beforeKeeping = vi.hoisted(() => ({ run: async () => {} }));
vi.mock('./ownFile.ts', async (load) => {
  const real = await load<typeof import('./ownFile.ts')>();
  return {
    ...real,
    setAsideOwnFile: async (root: string, file: string) => {
      await beforeKeeping.run();
      return real.setAsideOwnFile(root, file);
    },
  };
});

/** Put `text` in `file` in one step, as the canvas itself writes: a watcher busy enough can read a half-written file. */
async function writeWhole(file: string, text: string) {
  await fs.writeFile(`${file}.part`, text);
  await fs.rename(`${file}.part`, file);
}

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'canvas-board-'));
const cleanUp = (dir: string) => fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
const board = { version: 2, frames: [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] };

describe('BoardFile', () => {
  it('sets aside a board too large to read, and says so', async () => {
    const root = await tempDir();
    const saved = path.join(root, '.canvas', 'board.json');
    await fs.mkdir(path.dirname(saved));
    await fs.writeFile(saved, '');
    await fs.truncate(saved, MAX_OWN_FILE + 1);
    const file = new BoardFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    expect(file.notice).toContain('board.json.unreadable');
    await expect(fs.stat(saved)).rejects.toThrow();
    await cleanUp(root);
  });

  it('writes nothing for the same board saved by another page, and keeps its stamp', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    const first = await file.set({ ...board, savedBy: 'tab-a' });
    const saved = path.join(root, '.canvas', 'board.json');
    const text = await fs.readFile(saved, 'utf8');
    expect(await file.set({ ...board, savedBy: 'tab-b' })).toBe(first);
    expect(await fs.readFile(saved, 'utf8')).toBe(text);
    expect(text).not.toContain('savedBy');
    await cleanUp(root);
  });

  it('writes the same board again after a write that failed', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    // A file where the folder should be: the write fails.
    await fs.writeFile(path.join(root, '.canvas'), '');
    await expect(file.set(board)).rejects.toThrow();
    await fs.rm(path.join(root, '.canvas'));
    await file.set(board);
    expect(JSON.parse(await fs.readFile(path.join(root, '.canvas', 'board.json'), 'utf8')).frames).toHaveLength(1);
    await cleanUp(root);
  });

  it('keeps the board in .canvas/board.json, for the next start', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    const savedAt = await file.set(board);
    expect(file.get()).toEqual({ ...board, savedAt });

    const again = new BoardFile(root);
    await again.load();
    expect(again.get()).toEqual({ ...board, savedAt });

    await again.clear();
    await expect(fs.stat(path.join(root, '.canvas', 'board.json'))).rejects.toThrow();
    await cleanUp(root);
  });

  it('keeps the stamp out of the file, and writes nothing for a save that changes nothing', async () => {
    const root = await tempDir();
    const saved = path.join(root, '.canvas', 'board.json');
    const file = new BoardFile(root);
    await file.load();
    const first = await file.set(board);
    const text = await fs.readFile(saved, 'utf8');
    expect(text).not.toContain('savedAt');
    const before = (await fs.stat(saved)).mtimeMs;
    await new Promise((r) => setTimeout(r, 20));
    expect(await file.set({ ...board })).toBe(first);
    expect((await fs.stat(saved)).mtimeMs).toBe(before);
    const second = await file.set({ ...board, notes: [{ id: 'n' }] });
    expect(second).toBeGreaterThan(first);
    expect(await fs.readFile(saved, 'utf8')).not.toBe(text);
    await cleanUp(root);
  });

  it('keeps the file of its stamp out of git from the first save', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    await file.set(board);
    const ignored = await fs.readFile(path.join(root, '.canvas', '.gitignore'), 'utf8');
    expect(ignored.split('\n')).toContain('board-stamp.json');
    await cleanUp(root);
  });

  it('keeps its stamp over a restart when the file is as it was left, and takes a new one when it is not', async () => {
    const root = await tempDir();
    const saved = path.join(root, '.canvas', 'board.json');
    const file = new BoardFile(root);
    await file.load();
    const first = await file.set(board);
    const same = new BoardFile(root);
    await same.load();
    expect(same.get()).toEqual({ ...board, savedAt: first });

    await fs.writeFile(saved, `${JSON.stringify({ ...board, notes: [{ id: 'n' }] })}\n`);
    const changed = new BoardFile(root);
    await changed.load();
    expect((changed.get() as { savedAt: number }).savedAt).toBeGreaterThan(first);
    await cleanUp(root);
  });

  it('reads a file from before stamps left it, and a sidecar that is damaged', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'board.json'), JSON.stringify({ ...board, savedAt: 42 }));
    await fs.writeFile(path.join(root, '.canvas', 'board-stamp.json'), '{ nope');
    const file = new BoardFile(root);
    await file.load();
    expect((file.get() as { savedAt: number }).savedAt).toBe(42);
    await cleanUp(root);
  });

  it('applies writes in order, so the last one wins', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await Promise.all([file.set({ n: 1 }), file.set({ n: 2 }), file.set({ n: 3 })]);
    const again = new BoardFile(root);
    await again.load();
    expect(again.get()).toMatchObject({ n: 3 });
    await cleanUp(root);
  });

  it('stamps with its own clock, ignoring any stamp sent, and always moves forward', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    const before = Date.now();
    const first = await file.set({ savedAt: 1 });
    expect(first).toBeGreaterThanOrEqual(before);
    // A save that changes nothing keeps the stamp, so each of these says something new.
    const stamps = [first, await file.set({ n: 1 }), await file.set({ n: 2 }), await file.set({ n: 3 })];
    for (let i = 1; i < stamps.length; i++) expect(stamps[i]).toBeGreaterThan(stamps[i - 1]);

    // A clock set far ahead when the file was written doesn't send stamps backward.
    const ahead = Date.now() + 1e9;
    await fs.writeFile(path.join(root, '.canvas', 'board.json'), JSON.stringify({ savedAt: ahead }));
    const again = new BoardFile(root);
    await again.load();
    expect(await again.set({})).toBe(ahead + 1);
    await cleanUp(root);
  });

  it('amends the board in place, keeping its stamp', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    await file.amend(() => ({ n: 1 }));
    expect(file.get()).toBeNull();
    const savedAt = await file.set({ n: 1 });
    await file.amend((b) => ({ ...(b as object), n: 2 }));
    expect(file.get()).toEqual({ n: 2, savedAt });
    const again = new BoardFile(root);
    await again.load();
    expect(again.get()).toEqual({ n: 2, savedAt });
    await cleanUp(root);
  });

  it('starts empty when the file is damaged', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'board.json'), '{ not json');
    const file = new BoardFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    await cleanUp(root);
  });

  describe('a file it could not read is kept before anything replaces it', () => {
    const kept = (root: string, name = 'board.json.unreadable') => path.join(root, '.canvas', name);
    const saved = (root: string) => path.join(root, '.canvas', 'board.json');
    const withFile = async (text: string) => {
      const root = await tempDir();
      await fs.mkdir(path.join(root, '.canvas'));
      await fs.writeFile(saved(root), text);
      return root;
    };

    it('sets aside a board from a newer canvas at start, and says so', async () => {
      const newer = JSON.stringify({ version: 99, frames: [{ id: 'f' }] });
      const root = await withFile(newer);
      const file = new BoardFile(root);
      await file.load();
      expect(file.get()).toBeNull();
      expect(file.notice).toContain('board.json.unreadable');
      expect(await fs.readFile(kept(root), 'utf8')).toBe(newer);
      await cleanUp(root);
    });

    it('sets aside JSON that is not a board object at start', async () => {
      const root = await withFile('[1, 2]');
      const file = new BoardFile(root);
      await file.load();
      expect(file.get()).toBeNull();
      expect(await fs.readFile(kept(root), 'utf8')).toBe('[1, 2]');
      await cleanUp(root);
    });

    it('leaves the boards of this version and of older ones in place', async () => {
      for (const version of [undefined, 1, 2]) {
        const root = await withFile(JSON.stringify({ version, frames: [] }));
        const file = new BoardFile(root);
        await file.load();
        expect(file.get()).toMatchObject({ frames: [] });
        expect(file.notice).toBeNull();
        await cleanUp(root);
      }
    });

    it('keeps a file left with merge markers while running, which the next save would replace', async () => {
      const root = await tempDir();
      const file = new BoardFile(root);
      await file.load();
      await file.set({ n: 1 });
      const marked = '<<<<<<< HEAD\n{"n":2}\n=======\n{"n":3}\n>>>>>>> branch\n';
      await fs.writeFile(saved(root), marked);
      await file.set({ n: 4 });
      expect(await fs.readFile(kept(root), 'utf8')).toBe(marked);
      expect(JSON.parse(await fs.readFile(saved(root), 'utf8'))).toEqual({ n: 4 });
      await cleanUp(root);
    });

    it('keeps a newer board written while running, for a save and for a clear', async () => {
      const root = await tempDir();
      const file = new BoardFile(root);
      await file.load();
      await file.set({ n: 1 });
      const newer = JSON.stringify({ version: 99 });
      await fs.writeFile(saved(root), newer);
      await file.set({ n: 2 });
      expect(await fs.readFile(kept(root), 'utf8')).toBe(newer);
      await fs.writeFile(saved(root), '{ half');
      await file.clear();
      expect(await fs.readFile(kept(root, 'board.json.2.unreadable'), 'utf8')).toBe('{ half');
      await cleanUp(root);
    });

    it('keeps nothing when the file is its own or a board someone else wrote', async () => {
      const root = await tempDir();
      const file = new BoardFile(root);
      await file.load();
      await file.set({ n: 1 });
      await file.set({ n: 2 });
      await fs.writeFile(saved(root), JSON.stringify({ n: 3 }));
      await file.set({ n: 4 });
      expect(await fs.readdir(path.join(root, '.canvas'))).not.toContain('board.json.unreadable');
      await cleanUp(root);
    });

    it('never replaces an earlier kept copy with a different one', async () => {
      const root = await withFile('first {');
      await fs.writeFile(kept(root), 'older kept');
      const file = new BoardFile(root);
      await file.load();
      expect(await fs.readFile(kept(root), 'utf8')).toBe('older kept');
      expect(await fs.readFile(kept(root, 'board.json.2.unreadable'), 'utf8')).toBe('first {');
      await cleanUp(root);
    });

    it('says which file it kept, once, when a save keeps one aside while running', async () => {
      const root = await tempDir();
      const file = new BoardFile(root);
      await file.load();
      const said: unknown[] = [];
      file.onSaid((s) => said.push(s));
      await file.set({ n: 1 });
      await fs.writeFile(saved(root), '<<<<<<< HEAD\n{');
      await file.set({ n: 2 });
      await file.set({ n: 3 });
      expect(said).toEqual([{ kind: 'kept', kept: '.canvas/board.json.unreadable' }]);
      await fs.writeFile(saved(root), '{ half');
      await file.set({ n: 4 });
      expect(said[1]).toEqual({ kind: 'kept', kept: '.canvas/board.json.2.unreadable' });
      await cleanUp(root);
    });

    it('keeps the copies out of git like the other local files', async () => {
      const root = await withFile('{ no');
      const file = new BoardFile(root);
      await file.load();
      await file.set({ n: 1 });
      expect(await fs.readFile(path.join(root, '.canvas', '.gitignore'), 'utf8')).toContain('*.unreadable');
      await cleanUp(root);
    });
  });

  describe('watch', () => {
    const settle = () => new Promise((r) => setTimeout(r, 400));
    const HEARD = { timeout: 10_000 };

    it('hears a board changed on disk with a later stamp, and not its own saves', async () => {
      const root = await tempDir();
      const file = new BoardFile(root);
      await file.load();
      const heard: number[] = [];
      const stop = file.watch((savedAt) => heard.push(savedAt), 20);
      await settle();
      const first = await file.set({ n: 1 });
      await settle();
      expect(heard).toEqual([]);

      // A pull that kept the old stamp is still a change someone else made.
      await fs.writeFile(path.join(root, '.canvas', 'board.json'), JSON.stringify({ n: 2, savedAt: first }));
      await vi.waitFor(() => expect(heard).toHaveLength(1), HEARD);
      expect(heard[0]).toBeGreaterThan(first);
      expect(file.get()).toEqual({ n: 2, savedAt: heard[0] });

      // Text that isn't a board is left alone until it reads as one.
      await fs.writeFile(path.join(root, '.canvas', 'board.json'), '<<<<<<< HEAD\n{');
      await settle();
      expect(heard).toHaveLength(1);
      expect(file.get()).toMatchObject({ n: 2 });
      stop();
      await cleanUp(root);
    });
  });

  // Another program writing in place: the first read finds half a board, and the rest is there a moment later.
  it('reads a board it can not read a second time before saying anything', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    await file.set(board);
    const target = path.join(root, '.canvas', 'board.json');
    const whole = JSON.stringify({ ...board, n: 2 });
    const said: unknown[] = [];
    const heard: number[] = [];
    let pauses = 0;
    file.onSaid((s) => said.push(s));
    const stop = file.watch(
      (savedAt) => heard.push(savedAt),
      20,
      async () => {
        pauses++;
        await fs.writeFile(target, whole);
      },
    );
    try {
      await heardIn(path.dirname(target));
      await fs.writeFile(target, whole.slice(0, 10));
      await vi.waitFor(() => expect(heard).toHaveLength(1), { timeout: 20_000 });
      expect(pauses).toBe(1);
      expect(said).toEqual([]);
      expect(file.get()).toMatchObject({ n: 2 });
    } finally {
      stop();
      await cleanUp(root);
    }
  }, 60_000);

  it('says a file left unreadable while running can not be read, and says it again only for other text', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    await file.set({ n: 1 });
    const said: unknown[] = [];
    file.onSaid((s) => said.push(s));
    const stop = file.watch(() => {}, 20);
    const board = path.join(root, '.canvas', 'board.json');
    await heardIn(path.dirname(board));
    await fs.writeFile(board, '<<<<<<< HEAD\n{');
    await vi.waitFor(() => expect(said).toEqual([{ kind: 'unreadable', mergeable: false }]), { timeout: 20_000 });
    await fs.writeFile(board, '<<<<<<< HEAD\n{\n');
    // Heard when the watcher gets to it, which on a busy machine is not within any fixed time.
    await vi.waitFor(() => expect(said).toHaveLength(2), { timeout: 20_000 });
    stop();
    await cleanUp(root);
  }, 60_000);

  it('says when a file it could not read reads again, and says it unreadable again if it breaks again', async () => {
    const root = await tempDir();
    const saved = new BoardFile(root);
    await saved.load();
    await saved.set(board);
    const file = path.join(root, '.canvas', 'board.json');
    const text = await fs.readFile(file, 'utf8');
    const said: unknown[] = [];
    saved.onSaid((s) => said.push(s.kind));
    const stop = saved.watch(() => {}, 20);
    try {
      await heardIn(path.join(root, '.canvas'));
      await fs.writeFile(file, '<<<<<<< HEAD\n');
      await vi.waitFor(() => expect(said).toEqual(['unreadable']), { timeout: 20_000 });
      // As `git merge --abort` leaves it: exactly the board the canvas wrote.
      await fs.writeFile(file, text);
      await vi.waitFor(() => expect(said).toEqual(['unreadable', 'readable']), { timeout: 20_000 });
      await fs.writeFile(file, '<<<<<<< HEAD\n');
      await vi.waitFor(() => expect(said).toEqual(['unreadable', 'readable', 'unreadable']), { timeout: 20_000 });
    } finally {
      stop();
      await cleanUp(root);
    }
  });

  it('keeps a board that has merge conflicts, which the next save would otherwise replace', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'board.json'), '<<<<<<< HEAD\n{}');
    const file = new BoardFile(root);
    await file.load();
    await file.set({ frames: [] });
    const kept = await fs.readFile(path.join(root, '.canvas', 'board.json.unreadable'), 'utf8');
    expect(kept).toContain('<<<<<<<');
    expect(file.notice).toContain('board.json.unreadable');
    await cleanUp(root);
  });
});

describe('BoardFile: a file taken away as it is being kept', () => {
  it('saves anyway, when something removes it between the read and the keeping', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    await file.set(board);
    const onDisk = path.join(root, '.canvas', 'board.json');
    await fs.writeFile(onDisk, '<<<<<<< HEAD\n');
    // The removal lands in the instant after the file is found unreadable and before it is moved aside.
    vi.spyOn(beforeKeeping, 'run').mockImplementationOnce(() => fs.rm(onDisk));
    await file.set({ ...board, notes: [{ id: 'n' }] });
    expect(JSON.parse(await fs.readFile(onDisk, 'utf8')).notes).toEqual([{ id: 'n' }]);
    vi.restoreAllMocks();
    await cleanUp(root);
  });
});

describe("BoardFile: a newer canvas's board", () => {
  const newer = JSON.stringify({ version: 3, frames: [] });

  it('says at start to update the canvas, and which file to put back', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'board.json'), newer);
    await fs.writeFile(path.join(root, '.canvas', 'board.json.unreadable'), 'something else');
    const file = new BoardFile(root);
    await file.load();
    expect(file.notice).toContain('from a newer version of the canvas');
    expect(file.notice).toContain('Update the canvas');
    expect(file.notice).toContain('rename .canvas/board.json.2.unreadable to board.json');
    await cleanUp(root);
  });

  it('says so while running too, before and after a save keeps the file', async () => {
    const root = await tempDir();
    const file = new BoardFile(root);
    await file.load();
    await file.set(board);
    const said: unknown[] = [];
    file.onSaid((s) => said.push(s));
    const stop = file.watch(() => {}, 20);
    const onDisk = path.join(root, '.canvas', 'board.json');
    await heardIn(path.dirname(onDisk));
    await writeWhole(onDisk, newer);
    await vi.waitFor(() => expect(said).toEqual([{ kind: 'unreadable', mergeable: false, newer: true }]), {
      timeout: 20_000,
    });
    stop();
    await file.set({ ...board, notes: [{ id: 'n' }] });
    expect(said[1]).toEqual({ kind: 'kept', kept: '.canvas/board.json.unreadable', newer: true });
    await cleanUp(root);
  }, 60_000);
});

describe('BoardFile: a file left with the two sides of a merge', () => {
  const frame = (id: string, x: number) => ({ id, path: '/', device: 'Laptop', x, y: 0 });
  const board = (frames: ReturnType<typeof frame>[]) => ({ version: 2, frames, notes: [], connectors: [] });
  const text = (b: object) => `${JSON.stringify(b, null, 2)}\n`;
  const marked = `<<<<<<< HEAD\n${text(board([frame('a', 0), frame('ours', 5)]))}=======\n${text(
    board([frame('a', 0), frame('theirs', 9)]),
  )}>>>>>>> branch\n`;
  const file = (root: string) => path.join(root, '.canvas', 'board.json');

  it('says a merge of two boards can be put together, and puts them together from the last board it had', async () => {
    const root = await tempDir();
    const saved = new BoardFile(root);
    await saved.load();
    await saved.set(board([frame('a', 0)]));
    const said: unknown[] = [];
    saved.onSaid((s) => said.push(s));
    const stop = saved.watch(() => {}, 20);
    await heardIn(path.dirname(file(root)));
    await writeWhole(file(root), marked);
    await vi.waitFor(() => expect(said).toEqual([{ kind: 'unreadable', mergeable: true, sides: ['HEAD', 'branch'] }]), {
      timeout: 20_000,
    });
    stop();

    const before = (saved.get() as { savedAt: number }).savedAt;
    const at = await saved.mergeSides();
    expect(at).toBeGreaterThan(before);
    const now = JSON.parse(await fs.readFile(file(root), 'utf8'));
    expect(now.frames.map((f: { id: string }) => f.id)).toEqual(['a', 'theirs', 'ours']);
    // The marked file was kept aside first, as for any save.
    expect(await fs.readFile(path.join(root, '.canvas', 'board.json.unreadable'), 'utf8')).toBe(marked);
    await cleanUp(root);
  }, 60_000);

  it('does nothing for a file that is not a merge of two boards', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    const saved = new BoardFile(root);
    await saved.load();
    await saved.set(board([frame('a', 0)]));
    expect(await saved.mergeSides()).toBeNull();
    await fs.writeFile(file(root), '<<<<<<< HEAD\n{"version":2}\n=======\nnot json\n>>>>>>> b\n');
    expect(await saved.mergeSides()).toBeNull();
    expect(await fs.readFile(file(root), 'utf8')).toContain('<<<<<<<');
    await cleanUp(root);
  });
});

describe('the board API', () => {
  let server: http.Server;
  let root: string;
  let url: string;
  /** The canvas's own page, which alone may change the board. */
  let origin: string;

  beforeAll(async () => {
    root = await tempDir();
    server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
    origin = `http://localhost:${(server.address() as AddressInfo).port}`;
    url = `${origin}/__canvas/api/board/saved`;
  });

  afterAll(async () => {
    server.close();
    await cleanUp(root);
  });

  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetchAsPage(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, ...headers },
      body: JSON.stringify(body),
    });

  it('saves, returns and removes the board', async () => {
    expect(await (await fetchAsPage(url)).json()).toBeNull();
    const res = await post(board);
    expect(res.status).toBe(200);
    const { savedAt } = await res.json();
    expect(await (await fetchAsPage(url)).json()).toEqual({ ...board, savedAt });
    expect((await fetchAsPage(url, { method: 'DELETE', headers: { origin } })).status).toBe(200);
    expect(await (await fetchAsPage(url)).json()).toBeNull();
  });

  it('refuses anything but an object, and other origins', async () => {
    expect((await post([1, 2])).status).toBe(400);
    expect((await post('text')).status).toBe(400);
    expect((await post(board, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await fetch(url, { method: 'DELETE', headers: { origin: 'http://evil.example' } })).status).toBe(403);
  });
});
