import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TrackedEditsFile } from './trackedEdits.ts';

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'canvas-tracked-'));
const cleanUp = (dir: string) => fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
const saved = { version: 1, edits: [{ frameId: 'f', elementId: 'e', group: 'g' }] };

describe('TrackedEditsFile', () => {
  it('keeps the edits in .canvas/tracked-edits.json, for the next start and the next browser', async () => {
    const root = await tempDir();
    const file = new TrackedEditsFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    await file.set(saved);
    const again = new TrackedEditsFile(root);
    await again.load();
    expect(again.get()).toEqual(saved);
    await cleanUp(root);
  });

  it('leaves no file when there are no edits, or once they are cleared', async () => {
    const root = await tempDir();
    const at = path.join(root, '.canvas', 'tracked-edits.json');
    const file = new TrackedEditsFile(root);
    await file.load();
    await file.set({ version: 1, edits: [] });
    await expect(fs.stat(at)).rejects.toThrow();
    await file.set(saved);
    await expect(fs.stat(at)).resolves.toBeTruthy();
    await file.set({ version: 1, edits: [] });
    await expect(fs.stat(at)).rejects.toThrow();
    await file.set(saved);
    await file.clear();
    await expect(fs.stat(at)).rejects.toThrow();
    expect(file.get()).toBeNull();
    await cleanUp(root);
  });

  it('sets aside a file that is not JSON and starts with none', async () => {
    const root = await tempDir();
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'tracked-edits.json'), '{ not json');
    const file = new TrackedEditsFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    await expect(fs.stat(path.join(root, '.canvas', 'tracked-edits.json.unreadable'))).resolves.toBeTruthy();
    await cleanUp(root);
  });

  it('holds back a save built on another list than the one kept, in this run or an earlier one', async () => {
    const root = await tempDir();
    const file = new TrackedEditsFile(root);
    await file.load();
    // Nothing is kept, so a tab that never had a list overwrites nothing; a script says no base at all.
    expect(file.isBehind(null)).toBe(false);
    const first = await file.set(saved);
    expect(file.isBehind(first)).toBe(false);
    expect(file.isBehind(null)).toBe(true);
    expect(file.isBehind(undefined)).toBe(false);
    const second = await file.set({ version: 1, edits: [] });
    expect(second).not.toBe(first);
    // A tab still holding the edits another discarded is behind, though none are kept.
    expect(file.isBehind(first)).toBe(true);
    const again = new TrackedEditsFile(root);
    await again.load();
    expect(again.isBehind(second)).toBe(true);
    await cleanUp(root);
  });

  it('does not take a list that could not be written as kept', async () => {
    const root = await tempDir();
    const file = new TrackedEditsFile(root);
    await file.load();
    const first = await file.set(saved);
    const at = path.join(root, '.canvas', 'tracked-edits.json');
    await fs.rm(at);
    await fs.mkdir(path.join(at, 'in-the-way'), { recursive: true });
    await expect(file.set({ version: 1, edits: [{ later: true }] })).rejects.toThrow();
    expect(file.get()).toEqual(saved);
    expect(file.isBehind(first)).toBe(true);
    await cleanUp(root);
  });
});
