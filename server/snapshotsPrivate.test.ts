import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { PrivateSetting } from '../src/shared/privateSelectors.ts';
import { SnapshotFiles } from './snapshots.ts';

// What a project leaves out of its snapshots (`.canvas/private.json`), as the files are kept.

let root: string;
let setting: PrivateSetting;
let files: SnapshotFiles;
const page = (over: object = {}) => ({ page: '/a', width: 1280, html: '<p>Jane</p>', scrollY: 0, ...over });

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-snapprivate-'));
  setting = { selectors: [], problem: null };
  files = new SnapshotFiles(root, { on: true, privateSetting: async () => setting });
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

it('refuses a page written out before the project named what to leave out', async () => {
  setting = { selectors: ['.name'], problem: null };
  await expect(files.write(page())).rejects.toThrow(/before the project named/);
  await expect(files.write(page({ leftOut: ['.other'] }))).rejects.toThrow();
  await files.write(page({ leftOut: ['.name', '.other'] }));
  expect((await files.list())[0].leftOut).toEqual(['.name', '.other']);
});

it('removes from disk the ones taken before it was named, and keeps the rest when one is taken away again', async () => {
  const old = await files.write(page());
  setting = { selectors: ['.name'], problem: null };
  const kept = await files.write(page({ page: '/b', leftOut: ['.name'] }));
  expect((await files.list()).map((s) => s.id)).toEqual([kept.id]);
  expect(await fs.readdir(path.join(root, '.canvas/snapshots'))).toEqual([`${kept.id}.html`, `${kept.id}.json`]);
  expect(await files.read(old.id)).toBeNull();
  setting = { selectors: [], problem: null };
  // Read afresh from disk, as another canvas would.
  const again = new SnapshotFiles(root, { on: true, privateSetting: async () => setting });
  expect((await again.list()).map((s) => s.id)).toEqual([kept.id]);
});

it('keeps nothing new, and removes nothing, while the setting can’t be read', async () => {
  await files.write(page());
  setting = { selectors: [], problem: 'It isn’t JSON.' };
  await expect(files.write(page({ page: '/b' }))).rejects.toThrow('It isn’t JSON.');
  expect(await files.list()).toHaveLength(1);
});

it('refuses a page that says it left out what the project names, and still has it in an attribute', async () => {
  setting = { selectors: ['.name'], problem: null };
  const write = (html: string) => files.write(page({ html, leftOut: ['.name'] }));
  await expect(write('<p class="name" title="Jane">████</p>')).rejects.toThrow();
  await expect(write('<p class="name">Jane</p>')).rejects.toThrow();
  await write('<p class="name" data-canvas-masked>████</p>');
});

it('removes the ones written before attributes were left out, whose pages may have names in them', async () => {
  const old = await files.write(page());
  const notes = path.join(root, '.canvas/snapshots', `${old.id}.json`);
  const { rules, ...before } = JSON.parse(await fs.readFile(notes, 'utf8'));
  expect(rules).toBeGreaterThan(1);
  await fs.writeFile(notes, JSON.stringify(before));
  const again = new SnapshotFiles(root, { on: true, privateSetting: async () => setting });
  expect(await again.list()).toEqual([]);
  expect(await fs.readdir(path.join(root, '.canvas/snapshots'))).toEqual([]);
});
