import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CodeChange } from '../src/shared/codeChange.ts';
import { watchProjectCode } from './projectCode.ts';

vi.setConfig({ testTimeout: 30_000 });

let repo: string;
let stop: () => void;
let heard: CodeChange[];
const put = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(repo, file)), { recursive: true });
  await fs.writeFile(path.join(repo, file), text);
};

beforeEach(async () => {
  repo = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-project-code-')));
  await put('web/package.json', '{ "dependencies": { "ui": "workspace:*" } }');
  await put('web/src/App.tsx', '');
  await put('ui/package.json', '{}');
  await put('ui/Button.tsx', '');
  await fs.mkdir(path.join(repo, 'web/node_modules'));
  await fs.symlink(path.join(repo, 'ui'), path.join(repo, 'web/node_modules/ui'));
  heard = [];
});
afterEach(async () => {
  stop();
  await fs.rm(repo, { recursive: true, force: true });
});

/**
 * Write `file` until it's heard, macOS starting to hear a moment after it's asked to, and give that change: the first
 * written since the first of these writes, not one told late of a file written before.
 */
const hears = async (file: string): Promise<CodeChange> => {
  let first = Number.POSITIVE_INFINITY;
  return vi.waitFor(
    async () => {
      await put(file, String(Date.now()));
      first = Math.min(first, (await fs.stat(path.join(repo, file))).mtimeMs);
      const change = heard.find((c) => c.from >= first);
      if (!change) throw new Error(`${file} was not heard`);
      return change;
    },
    { timeout: 10_000, interval: 400 },
  );
};

it('hears a package linked from beside the project, naming nothing of it, and counts every change', async () => {
  await put('web/vite.config.ts', '');
  await put('web/index.html', '<script type="module" src="/src/App.tsx"></script>');
  stop = await watchProjectCode(path.join(repo, 'web'), (c) => void heard.push(c));
  expect(await hears('ui/Button.tsx')).not.toHaveProperty('files');
  expect((await hears('web/src/App.tsx')).files).toEqual(['src/App.tsx']);
  expect(heard.map((c) => c.count)).toEqual(heard.map((_, i) => i + 1));
});

it('names no file of a project whose pages don’t load each module by itself', async () => {
  stop = await watchProjectCode(path.join(repo, 'web'), (c) => void heard.push(c));
  expect(await hears('web/src/App.tsx')).not.toHaveProperty('files');
});
