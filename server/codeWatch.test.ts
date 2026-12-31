import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CodeChange } from '../src/shared/codeChange.ts';
import { isCodePath, watchCode } from './codeWatch.ts';

describe('isCodePath', () => {
  it('takes what a page is made from, whatever the framework', () => {
    for (const f of ['src/App.tsx', 'index.html', 'app/views/home.html.erb', 'a/b/Card.vue', 'style.css', 'en.json'])
      expect(isCodePath(f), f).toBe(true);
  });

  it('leaves out packages, builds, hidden folders and what a running app writes', () => {
    for (const f of [
      'node_modules/x/index.js',
      'packages/a/node_modules/x/index.js',
      '.git/HEAD',
      '.canvas/board.json',
      '.next/server/app.js',
      'dist/app.js',
      'data/dev.db',
      'server.log',
      '.env',
      'vite.config.ts.timestamp-1700-ab.mjs',
      'Makefile',
    ])
      expect(isCodePath(f), f).toBe(false);
  });
});

describe.each([
  ['one watcher for the tree', process.platform !== 'linux'],
  ['a watcher for each folder', false],
])('watchCode with %s', (_name, recursive) => {
  vi.setConfig({ testTimeout: 20_000 });
  let root: string;
  let stop: () => void;
  let heard: CodeChange[];

  const write = (file: string, text: string) => fs.writeFile(path.join(root, file), text);
  const start = async (options = {}) => {
    stop = await watchCode(root, (c) => void heard.push(c), { recursive, wait: 50, ...options });
    // macOS starts hearing a moment after it's asked to: write until something is heard, and let that be over.
    await vi.waitFor(
      async () => {
        await write('ready.js', String(Date.now()));
        expect(heard.length).toBeGreaterThan(0);
      },
      { timeout: 8000, interval: 100 },
    );
    await vi.waitFor(
      () => {
        const quiet = Date.now() - heard[heard.length - 1].at;
        expect(quiet).toBeGreaterThan(400);
      },
      { timeout: 8000 },
    );
    heard = [];
  };
  const isHeard = () => vi.waitFor(() => expect(heard.length).toBeGreaterThan(0), { timeout: 5000 });

  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-code-')));
    await fs.mkdir(path.join(root, 'src/deep'), { recursive: true });
    await fs.mkdir(path.join(root, 'node_modules/x'), { recursive: true });
    await write('src/deep/a.css', 'a{}');
    heard = [];
  });

  afterEach(async () => {
    stop();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('tells of a file changed deep in the project, with when it was written', async () => {
    await start();
    const before = Date.now();
    await write('src/deep/a.css', 'a{color:red}');
    await isHeard();
    // A file's time can be some ms behind the clock: Linux gives it the last tick's. The shell allows for as much.
    expect(heard[0].from).toBeGreaterThanOrEqual(before - 50);
    expect(heard[0].at).toBeLessThanOrEqual(Date.now());
  });

  it('hears nothing of packages or of files that are not code, and still hears the code after them', async () => {
    await start();
    await write('node_modules/x/index.js', '1');
    await write('src/app.log', 'line');
    await write('src/deep/a.css', 'a{color:blue}');
    await isHeard();
    const { ctimeMs } = await fs.stat(path.join(root, 'src/deep/a.css'));
    // The burst began at the file's first write, and its change time is of its last: a file system that keeps
    // fractions of a millisecond (ext4) shows the two apart.
    expect(heard[0].from).toBeLessThanOrEqual(ctimeMs + 1);
    expect(heard[0].from).toBeGreaterThan(ctimeMs - 50);
  });

  it('tells of a file removed, and of one in a folder made since', async () => {
    await start();
    await fs.rm(path.join(root, 'src/deep/a.css'));
    await isHeard();
    await fs.mkdir(path.join(root, 'src/new'));
    await write('src/new/b.js', '1');
    await vi.waitFor(() => expect(heard.length).toBeGreaterThan(1), { timeout: 5000 });
    heard = [];
    await write('src/new/b.js', '2');
    await isHeard();
  });

  it('says nothing once stopped', async () => {
    await start();
    await write('src/deep/a.css', 'b{}');
    stop();
    await new Promise((r) => setTimeout(r, 200));
    expect(heard).toEqual([]);
  });
});

it('tells no write from just before it began, though a watcher does, and tells one from just after', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-code-')));
  let tell: (event: string, file: string) => void = () => {};
  const watched = (_dir: string, _options: object, listener: typeof tell) => {
    tell = listener;
    return { on: vi.fn(), close: vi.fn() };
  };
  await fs.writeFile(path.join(root, 'a.js'), '1');
  const { mtimeMs, ctimeMs } = await fs.stat(path.join(root, 'a.js'));
  const wrote = Math.floor(Math.max(mtimeMs, ctimeMs));
  /** What is told of that write by a watch that began `after` ms from it, a clock giving whole ms only. */
  const toldWhenBegun = async (after: number) => {
    const heard: CodeChange[] = [];
    const now = () => wrote + after;
    const stop = await watchCode(root, (c) => void heard.push(c), {
      recursive: true,
      wait: 0,
      now,
      watch: watched as never,
    });
    tell('change', 'a.js');
    await new Promise((r) => setTimeout(r, 100));
    stop();
    return heard.map((c) => c.files);
  };
  expect(await toldWhenBegun(0)).toEqual([]);
  expect(await toldWhenBegun(-1)).toEqual([['a.js']]);
  await fs.rm(root, { recursive: true, force: true });
});

it('watches no more folders one by one than it may', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-code-')));
  for (const d of ['a', 'b', 'c']) await fs.mkdir(path.join(root, d));
  const watched = vi.fn(() => ({ on: vi.fn(), close: vi.fn() }));
  const stop = await watchCode(root, () => {}, { recursive: false, maxFolders: 2, watch: watched as never });
  expect(watched).toHaveBeenCalledTimes(2);
  stop();
  await fs.rm(root, { recursive: true, force: true });
});

it('says when there is code it can’t hear of: a folder it couldn’t watch, or more than it may', async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-unheard-')));
  const onUnheard = vi.fn();
  const refused = () => {
    throw new Error('no more watches');
  };
  (await watchCode(root, () => {}, { recursive: true, watch: refused as never, onUnheard }))();
  expect(onUnheard).toHaveBeenCalled();
  onUnheard.mockClear();
  await fs.mkdir(path.join(root, 'a/b/c'), { recursive: true });
  (await watchCode(root, () => {}, { recursive: false, maxFolders: 2, onUnheard }))();
  expect(onUnheard).toHaveBeenCalled();
  onUnheard.mockClear();
  (await watchCode(root, () => {}, { recursive: false, onUnheard }))();
  expect(onUnheard).not.toHaveBeenCalled();
  await fs.rm(root, { recursive: true });
});

describe('a watcher that fails', () => {
  let root: string;
  beforeEach(async () => {
    root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-unheard-')));
    await fs.mkdir(path.join(root, 'src'));
  });
  afterEach(() => fs.rm(root, { recursive: true, force: true }));
  const failing = () => {
    const made: EventEmitter[] = [];
    const watch = () => {
      const watcher = Object.assign(new EventEmitter(), { close() {} });
      made.push(watcher);
      return watcher;
    };
    return { made, watch: watch as never };
  };

  it('is said to, once it began, where its folder is still there', async () => {
    const { made, watch } = failing();
    const onUnheard = vi.fn();
    await watchCode(root, () => {}, { recursive: true, watch, onUnheard });
    expect(onUnheard).not.toHaveBeenCalled();
    made[0].emit('error', new Error('EMFILE'));
    await vi.waitFor(() => expect(onUnheard).toHaveBeenCalledOnce());
  });

  it('is nothing to say of a folder that went, nor once it was stopped', async () => {
    const { made, watch } = failing();
    const onUnheard = vi.fn();
    const stop = await watchCode(root, () => {}, { recursive: false, watch, onUnheard });
    await fs.rm(path.join(root, 'src'), { recursive: true });
    made[1].emit('error', new Error('EPERM'));
    stop();
    made[0].emit('error', new Error('EMFILE'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onUnheard).not.toHaveBeenCalled();
  });

  it('is nothing to say where a folder was gone before it could be watched, unless it is the project itself', async () => {
    const gone = (of: string) => (dir: string) => {
      if (dir === of) throw Object.assign(new Error('gone'), { code: 'ENOENT' });
      return Object.assign(new EventEmitter(), { close() {} });
    };
    const onUnheard = vi.fn();
    const watching = (of: string) =>
      watchCode(root, () => {}, { recursive: false, watch: gone(of) as never, onUnheard });
    await watching(path.join(root, 'src'));
    expect(onUnheard).not.toHaveBeenCalled();
    await watching(root);
    expect(onUnheard).toHaveBeenCalled();
  });
});
