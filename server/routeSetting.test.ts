import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import { RouteSettingFile } from './routeSetting.ts';

let root: string;
let setting: RouteSettingFile;
const file = () => path.join(root, '.canvas/routes.json');
const saved = async () => JSON.parse(await fs.readFile(file(), 'utf8'));
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-routes-'));
  setting = new RouteSettingFile(root);
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

it('makes the file, and changes made at once are each kept', async () => {
  expect(await setting.read()).toEqual({ apart: [], same: [], problem: null });
  const got = await Promise.all(['/a/:id', '/b/:id', '/c/:id'].map((route) => setting.change({ route, as: 'apart' })));
  expect(got[2]).toEqual({ apart: ['/a/:id', '/b/:id', '/c/:id'], same: [], problem: null });
  expect(await saved()).toEqual({ apart: ['/a/:id', '/b/:id', '/c/:id'], same: [] });
  await setting.change({ route: '/b/:id', as: 'shared' });
  expect((await saved()).apart).toEqual(['/a/:id', '/c/:id']);
});

it('never writes over a file it can’t read, and goes on once it’s put right', async () => {
  await fs.mkdir(path.dirname(file()));
  const broken = '{"apart": [\n<<<<<<< ours';
  await fs.writeFile(file(), broken);
  await expect(setting.change({ route: '/a/:id', as: 'apart' })).rejects.toMatchObject({ status: 409 });
  expect(await fs.readFile(file(), 'utf8')).toBe(broken);
  await fs.writeFile(file(), '{}');
  await setting.change({ route: '/a/:id', as: 'apart' });
  expect((await saved()).apart).toEqual(['/a/:id']);
});

it('hears it change, by hand or by the board', async () => {
  await fs.mkdir(path.dirname(file()));
  const changed = vi.fn();
  const stop = setting.watch(changed, 10);
  try {
    await heardIn(path.dirname(file()));
    await setting.change({ route: '/a/:id', as: 'apart' });
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1), { timeout: 5000 });
    await fs.writeFile(file(), '{}');
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2), { timeout: 5000 });
  } finally {
    stop();
  }
});
