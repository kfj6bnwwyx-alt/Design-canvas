import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it, vi } from 'vitest';
import { writeOwnFile } from './ownFile.ts';

// A name a project could have ready, which is what `wx` is there for should it ever manage to guess one.
vi.mock('node:crypto', () => ({ randomUUID: () => 'guessed' }));

it("won't write through a link standing where its temporary file goes", async () => {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-tmp-')));
  await fs.mkdir(path.join(root, '.canvas'));
  await fs.writeFile(path.join(root, '.env'), 'SECRET=1');
  await fs.symlink('../.env', path.join(root, '.canvas', 'a.json.guessed.tmp'));
  await expect(writeOwnFile(root, path.join(root, '.canvas', 'a.json'), 'x')).rejects.toThrow();
  expect(await fs.readFile(path.join(root, '.env'), 'utf8')).toBe('SECRET=1');
  await fs.rm(root, { recursive: true, force: true });
});
