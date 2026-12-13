import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FitsFile } from './fitsFile.ts';

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'canvas-fits-'));
const saved = { version: 1, fits: { a: { path: '/', height: 500 } } };

describe('FitsFile', () => {
  it('keeps the fits in .canvas/fits.json, for the next start and the next browser', async () => {
    const root = await tempDir();
    const file = new FitsFile(root);
    await file.load();
    expect(file.get()).toBeNull();
    await file.set(saved);
    const again = new FitsFile(root);
    await again.load();
    expect(again.get()).toEqual(saved);
    await file.clear();
    await expect(fs.stat(path.join(root, '.canvas', 'fits.json'))).rejects.toThrow();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('keeps itself out of git, like every file in .canvas/ that is one machine’s', async () => {
    const root = await tempDir();
    const file = new FitsFile(root);
    await file.set(saved);
    expect(await fs.readFile(path.join(root, '.canvas', '.gitignore'), 'utf8')).toMatch(/^fits\.json$/m);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
});
