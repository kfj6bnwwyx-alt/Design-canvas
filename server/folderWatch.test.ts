import { mkdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import { watchFolder } from './folderWatch.ts';

/** Every watcher made and every poll registered, counted through to the real ones, so a leak shows. */
const { watching, closed, polls } = vi.hoisted(() => ({
  watching: [] as import('node:fs').FSWatcher[],
  closed: new Set<import('node:fs').FSWatcher>(),
  polls: new Map<string, number>(),
}));

vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  return {
    ...real,
    watch: ((...args: Parameters<typeof real.watch>) => {
      const w = real.watch(...args);
      watching.push(w);
      const close = w.close.bind(w);
      w.close = () => {
        closed.add(w);
        close();
      };
      return w;
    }) as typeof real.watch,
    watchFile: ((file: string, ...rest: unknown[]) => {
      polls.set(file, (polls.get(file) ?? 0) + 1);
      return (real.watchFile as (...a: unknown[]) => unknown)(file, ...rest);
    }) as typeof real.watchFile,
    unwatchFile: ((file: string, listener?: () => void) => {
      if (polls.get(file)) polls.set(file, (polls.get(file) ?? 0) - 1);
      real.unwatchFile(file, listener);
    }) as typeof real.unwatchFile,
  };
});

let root: string;
let heard: number;
let stop: () => void = () => {};
/** Long enough for what's heard to come on a busy machine; a poll that's met returns at once. */
const HEARD = { timeout: 10_000 };
const hear = () => {
  heard++;
};

/** `dir`'s watch is live, and what was said of finding that out has been said. */
async function live(dir: string) {
  await heardIn(dir);
  // Longer than any watch here waits for more.
  await new Promise((r) => setTimeout(r, 600));
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-watch-'));
  heard = 0;
});

afterEach(async () => {
  stop();
  await fs.rm(root, { recursive: true, force: true });
});

describe('watchFolder', () => {
  it('hears a burst of changes once', async () => {
    // The writes can be spread out on a busy machine: the wait for more is long enough that they're still a burst.
    stop = watchFolder(root, hear, 400);
    await live(root);
    const before = heard;
    await Promise.all(['a', 'b', 'c'].map((n) => fs.writeFile(path.join(root, n), n)));
    await expect.poll(() => heard, HEARD).toBe(before + 1);
    await new Promise((r) => setTimeout(r, 800));
    expect(heard).toBe(before + 1);
  }, 20_000);

  it('waits for a folder that is not there yet, and hears it made', async () => {
    const dir = path.join(root, 'later');
    stop = watchFolder(dir, hear, 20);
    await fs.mkdir(dir);
    await expect.poll(() => heard, HEARD).toBeGreaterThan(0);
    await live(dir);
    const before = heard;
    await fs.writeFile(path.join(dir, 'x'), 'x');
    await expect.poll(() => heard, HEARD).toBeGreaterThan(before);
  }, 30_000);

  it('hears a folder made before the first look for it', async () => {
    // Twenty at once: about half of such folders are there by the time the poll first looks, and that's no change to it.
    const heardOf = new Set<number>();
    const stops = Array.from({ length: 20 }, (_, i) => {
      const dir = path.join(root, `made-${i}`);
      const end = watchFolder(dir, () => heardOf.add(i), 20);
      mkdirSync(dir);
      return end;
    });
    try {
      await expect.poll(() => heardOf.size, HEARD).toBe(20);
    } finally {
      for (const end of stops) end();
    }
  }, 30_000);

  it('hears a folder that was removed and made again before the removal was looked at', async () => {
    // On Linux a watch is of the folder, not its path: the one made again is another, and the old watch hears nothing.
    const dir = path.join(root, 'again');
    await fs.mkdir(dir);
    stop = watchFolder(dir, hear, 200);
    await live(dir);
    await fs.rm(dir, { recursive: true });
    await fs.mkdir(dir);
    await new Promise((r) => setTimeout(r, 1500));
    const before = heard;
    await fs.writeFile(path.join(dir, 'x'), 'x');
    await expect.poll(() => heard, HEARD).toBeGreaterThan(before);
  }, 30_000);

  it('hears nothing once stopped', async () => {
    stop = watchFolder(root, hear, 20);
    stop();
    await fs.writeFile(path.join(root, 'a'), 'a');
    await new Promise((r) => setTimeout(r, 100));
    expect(heard).toBe(0);
  });
});

describe('watchFolder after its watcher fails', () => {
  it('watches again with one poll at most, and stop leaves no watcher, poll or timer behind', async () => {
    const dir = path.join(root, 'gone');
    await fs.mkdir(dir);
    stop = watchFolder(dir, hear, 20);
    const watcher = watching.at(-1);
    expect(watcher).toBeDefined();
    // The folder goes and the watcher fails: both the failure and the change it's heard as look for it again.
    await fs.rm(dir, { recursive: true });
    watcher?.emit('error', new Error('gone'));
    await new Promise((r) => setTimeout(r, 80));
    expect(polls.get(dir) ?? 0).toBe(1);
    stop();
    expect(polls.get(dir) ?? 0).toBe(0);
    expect(watching.filter((w) => !closed.has(w))).toHaveLength(0);
    const before = heard;
    await new Promise((r) => setTimeout(r, 80));
    expect(heard).toBe(before);
  });

  it('watches the folder again at once when it is still there', async () => {
    stop = watchFolder(root, hear, 20);
    watching.at(-1)?.emit('error', new Error('busy'));
    await new Promise((r) => setTimeout(r, 80));
    expect(polls.get(root) ?? 0).toBe(0);
    expect(watching.filter((w) => !closed.has(w))).toHaveLength(1);
    await live(root);
    const before = heard;
    await fs.writeFile(path.join(root, 'x'), 'x');
    await expect.poll(() => heard, HEARD).toBeGreaterThan(before);
  }, 20_000);
});
