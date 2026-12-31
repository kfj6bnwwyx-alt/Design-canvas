import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'parse5';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import { selectedIn } from './privateSelect.ts';
import { readPrivateSetting, watchPrivateSetting } from './privateSetting.ts';

let root: string;
const file = () => path.join(root, '.canvas/private.json');
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-private-'));
  await fs.mkdir(path.join(root, '.canvas'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

it('reads the setting, and takes no file for no setting', async () => {
  expect(await readPrivateSetting(root)).toEqual({ selectors: [], problem: null });
  await fs.writeFile(file(), '{"selectors":[".name"]}');
  expect(await readPrivateSetting(root)).toEqual({ selectors: ['.name'], problem: null });
});

it('says a link, a folder or a file past its size is a problem, never no setting', async () => {
  const elsewhere = path.join(root, 'elsewhere.json');
  await fs.writeFile(elsewhere, '{"selectors":[".name"]}');
  await fs.symlink(elsewhere, file());
  expect((await readPrivateSetting(root)).problem).toMatch(/can’t be read/);
  await fs.rm(file());
  await fs.writeFile(file(), `{"selectors":[]${' '.repeat(70_000)}}`);
  expect((await readPrivateSetting(root)).problem).toMatch(/can’t be read/);
  await fs.rm(file());
  await fs.mkdir(file());
  expect((await readPrivateSetting(root)).problem).toMatch(/can’t be read/);
});

it('hears it change, not the other files beside it', async () => {
  const changed = vi.fn();
  const stop = watchPrivateSetting(root, changed, 10);
  try {
    await heardIn(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas/board.json'), '{}');
    await fs.writeFile(file(), '{"selectors":[".name"]}');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1), { timeout: 5000 });
  } finally {
    stop();
  }
});

it('says a selector no saved page can answer for is a problem, and names it', async () => {
  await fs.writeFile(file(), '{"selectors":[".name", "[data-pii]", ".row:hover .name"]}');
  const { selectors, problem } = await readPrivateSetting(root);
  expect(selectors).toEqual([]);
  expect(problem).toContain('.row:hover .name');
});

it('says of one that took too long on a page that it did, and not to use what it uses', async () => {
  const selector = '.q ~ * ~ * ~ div';
  await fs.writeFile(file(), JSON.stringify({ selectors: ['.name', selector] }));
  expect((await readPrivateSetting(root)).problem).toBeNull();
  const page = parse(`<!doctype html><i class="q"></i>${'<div></div>'.repeat(6000)}`);
  expect(() => selectedIn(page, [selector])).toThrow(/too long/);
  const { selectors, problem } = await readPrivateSetting(root);
  expect(selectors).toEqual([]);
  expect(problem).toContain(`“${selector}”, which took too long to look for in one of your pages`);
  expect(problem).not.toMatch(/can’t be followed|nth-child/);
});
