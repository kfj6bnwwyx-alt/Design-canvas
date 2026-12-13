import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { appendOwnFile, CanvasFolderRefused, canvasFile, refuseWritesIn, writeOwnFile } from './ownFile.ts';

let root = '';
afterEach(async () => {
  refuseWritesIn(root, false);
  await fs.rm(root, { recursive: true, force: true });
});

it('writes nothing under a folder it was told to refuse, and writes again once that is taken back', async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-refused-')));
  const file = canvasFile(root, 'board.json');
  refuseWritesIn(root);
  await expect(writeOwnFile(root, file, '{}')).rejects.toBeInstanceOf(CanvasFolderRefused);
  await expect(appendOwnFile(root, canvasFile(root, 'activity.log'), 'x')).rejects.toBeInstanceOf(CanvasFolderRefused);
  await expect(fs.access(path.join(root, '.canvas'))).rejects.toThrow();

  refuseWritesIn(root, false);
  await writeOwnFile(root, file, '{}');
  expect(await fs.readFile(file, 'utf8')).toBe('{}');
});
