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
});
