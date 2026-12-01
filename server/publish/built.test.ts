import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { canvasRoot, filesIn } from './built.ts';

it('finds the canvas’s folder from source and from the bundle', async () => {
  const exists = async (f: string) => f === '/canvas/package.json';
  expect(await canvasRoot('/canvas/server/publish', exists)).toBe('/canvas');
  expect(await canvasRoot('/canvas/dist/server', exists)).toBe('/canvas');
  await expect(canvasRoot('/elsewhere', exists)).rejects.toThrow(/wasn't found/);
});

it('lists the files in a folder and the folders in it, leaving out links', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'built-'));
  try {
    await fs.mkdir(path.join(dir, 'assets'));
    await fs.writeFile(path.join(dir, 'index.html'), '');
    await fs.writeFile(path.join(dir, 'assets/app.js'), '');
    await fs.symlink('/etc/hosts', path.join(dir, 'hosts'));
    expect(await filesIn(dir)).toEqual(['assets/app.js', 'index.html']);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
