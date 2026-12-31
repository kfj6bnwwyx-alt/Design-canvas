import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'parse5';
import { afterEach, expect, it, vi } from 'vitest';
import { followPrivate, type PrivateNow } from './privateNow.ts';
import { selectedIn } from './privateSelect.ts';
import { readPrivateSetting } from './privateSetting.ts';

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

it('leaves everything out, and says so, once a selector has taken too long on a page', async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-privatenow-'));
  await fs.mkdir(path.join(root, '.canvas'));
  const slow = '.q ~ * ~ * ~ div';
  await fs.writeFile(path.join(root, '.canvas', 'private.json'), JSON.stringify({ selectors: [slow] }));
  const heard: (readonly string[])[] = [];
  now = await followPrivate(root, () => heard.push(now.selectors()), 10);
  expect(now.selectors()).toEqual([slow]);
  const page = `<!doctype html><i class="q"></i>${'<div></div>'.repeat(6000)}`;
  expect(() => selectedIn(parse(page), [slow])).toThrow(slow);
  await vi.waitFor(() => expect(heard.at(-1)).toEqual(['*']));
  expect((await readPrivateSetting(root)).problem).toContain(`“${slow}”`);
});
