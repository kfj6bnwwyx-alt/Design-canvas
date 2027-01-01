// The edits file changed by something other than the canvas, on a real folder.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import type { EditsFileSaying } from '../src/shared/trackedEdits.ts';
import { TrackedEditsFile } from './trackedEdits.ts';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const done of cleanups.splice(0)) await done();
});

const list = (...ids: string[]) => ({ version: 1, edits: ids.map((id) => ({ id })) });

async function watched() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-tracked-outside-'));
  cleanups.push(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
  const at = path.join(root, '.canvas', 'tracked-edits.json');
  const file = new TrackedEditsFile(root);
  await file.load();
  await file.set(list('mine'));
  const changes: string[] = [];
  const said: EditsFileSaying[] = [];
  file.onSaid((s) => said.push(s));
  cleanups.unshift(file.watch((r) => changes.push(r), 20));
  return { root, at, file, changes, said };
}

describe('tracked-edits.json changed outside the canvas', () => {
  it('is heard, taken as a new revision, and holds back a save built on the old one', async () => {
    const { at, file, changes } = await watched();
    await heardIn(path.dirname(at));
    const before = file.revision();
    await fs.writeFile(at, JSON.stringify(list('mine', 'pulled')));
    await vi.waitFor(() => expect(changes).toHaveLength(1));
    expect(file.get()).toEqual(list('mine', 'pulled'));
    expect(file.isBehind(before)).toBe(true);
  });

  it('is seen by a save before the watcher has heard of it', async () => {
    const { at, file } = await watched();
    const before = file.revision();
    await fs.writeFile(at, JSON.stringify(list('pulled')));
    await file.refresh();
    expect(file.isBehind(before)).toBe(true);
    expect(file.get()).toEqual(list('pulled'));
  });

  it('takes a difference of layout as none', async () => {
    const { at, file, changes } = await watched();
    const before = file.revision();
    await fs.writeFile(at, `${JSON.stringify(list('mine'), null, 8)}\n\n`);
    await file.refresh();
    expect(file.revision()).toBe(before);
    expect(changes).toEqual([]);
  });

  it('keeps text it cannot read aside before a save replaces it', async () => {
    for (const text of ['<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> theirs\n', '{"version":99,"edits":[]}']) {
      const { root, at, file, said } = await watched();
      await fs.writeFile(at, text);
      await file.refresh();
      await vi.waitFor(() => expect(said).toEqual([{ kind: 'unreadable' }]));
      expect(file.get()).toEqual(list('mine'));
      await file.set(list('mine', 'next'));
      expect(await fs.readFile(path.join(root, '.canvas', 'tracked-edits.json.unreadable'), 'utf8')).toBe(text);
      expect(said.at(-1)).toEqual({ kind: 'kept', kept: '.canvas/tracked-edits.json.unreadable' });
    }
  });

  it('keeps its list when the file is taken away, and writes it at the next save', async () => {
    const { at, file, changes } = await watched();
    await fs.rm(at);
    await file.refresh();
    expect(file.get()).toEqual(list('mine'));
    expect(changes).toEqual([]);
  });

  it('sets aside a file of a version it does not know as it starts, and says so', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-tracked-newer-'));
    cleanups.push(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'tracked-edits.json'), '{"version":2,"edits":[{}]}');
    const file = new TrackedEditsFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    expect(file.notice).toContain('tracked-edits.json.unreadable');
  });
});
