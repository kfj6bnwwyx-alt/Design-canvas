import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { followPrivate, type PrivateNow } from './privateNow.ts';

let root: string;
let now: PrivateNow;
afterEach(async () => {
  now.stop();
  await fs.rm(root, { recursive: true, force: true });
});

it('has what the file says, everything while it can’t be read, and tells of a change once it has it', async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-privatenow-'));
  await fs.mkdir(path.join(root, '.canvas'));
  const file = path.join(root, '.canvas', 'private.json');
  await fs.writeFile(file, '{ "selectors": [".a"] }');
  const heard: (readonly string[])[] = [];
  now = await followPrivate(root, () => heard.push(now.selectors()), 10);
  expect(now.selectors()).toEqual(['.a']);
  await fs.writeFile(file, '{ "selectors": [".b"] }');
  await vi.waitFor(() => expect(heard).toEqual([['.b']]));
  await fs.writeFile(file, 'nonsense');
  await now.refresh();
  expect(now.selectors()).toEqual(['*']);
});
