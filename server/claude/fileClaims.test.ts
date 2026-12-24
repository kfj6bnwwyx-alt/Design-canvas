import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileClaims, fileOf } from './fileClaims.ts';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-claims-'));
  await fs.mkdir(path.join(root, 'src'));
  await fs.writeFile(path.join(root, 'src/Button.tsx'), '');
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('fileOf', () => {
  it('is the file a tool changes, and nothing for one that changes none or any', () => {
    expect(fileOf('Edit', { file_path: 'a.ts' })).toBe('a.ts');
    expect(fileOf('NotebookEdit', { notebook_path: 'a.ipynb' })).toBe('a.ipynb');
    expect(fileOf('Bash', { command: 'ls', file_path: 'a.ts' })).toBeNull();
    expect(fileOf('constructor', { file_path: 'a.ts' })).toBeNull();
    expect(fileOf('Edit', {})).toBeNull();
  });
});

describe('FileClaims', () => {
  it('gives a file to the first run, until that run has gone', () => {
    const claims = new FileClaims(root);
    expect(claims.claim('a', 'src/Button.tsx')).toBe(true);
    expect(claims.claim('a', 'src/Button.tsx')).toBe(true);
    expect(claims.isTaken('a', 'src/Button.tsx')).toBe(false);
    expect(claims.claim('b', path.join(root, 'src/Button.tsx'))).toBe(false);
    expect(claims.claim('b', 'src/Card.tsx')).toBe(true);
    claims.release('a');
    expect(claims.claim('b', 'src/Button.tsx')).toBe(true);
    expect(claims.isTaken('a', 'src/Card.tsx')).toBe(true);
  });

  it('knows a file by where its path leads, through a link to it or to its folder', async () => {
    await fs.symlink('src/Button.tsx', path.join(root, 'Same.tsx'));
    await fs.symlink('src', path.join(root, 'lib'));
    const claims = new FileClaims(root);
    claims.claim('a', 'src/Button.tsx');
    for (const file of ['Same.tsx', 'lib/Button.tsx']) expect(claims.isTaken('b', file), file).toBe(true);
    expect(claims.isTaken('b', 'lib/Card.tsx')).toBe(false);
  });

  it('knows a file still to be made, by either name, before and after it is there', async () => {
    await fs.symlink('src/New.tsx', path.join(root, 'link.tsx'));
    for (const [mine, theirs] of [
      ['link.tsx', 'src/New.tsx'],
      ['src/New.tsx', 'link.tsx'],
    ]) {
      const claims = new FileClaims(root);
      claims.claim('a', mine);
      expect(claims.isTaken('b', theirs)).toBe(true);
      await fs.writeFile(path.join(root, 'src/New.tsx'), '');
      expect(claims.isTaken('b', theirs)).toBe(true);
      await fs.rm(path.join(root, 'src/New.tsx'));
    }
  });

  it('ends at a circle of links', async () => {
    await fs.symlink('b.ts', path.join(root, 'a.ts'));
    await fs.symlink('a.ts', path.join(root, 'b.ts'));
    expect(new FileClaims(root).claim('a', 'a.ts')).toBe(true);
  });

  it('takes two names that differ only in case for one, as many disks do', () => {
    const claims = new FileClaims(root);
    claims.claim('a', 'src/New.tsx');
    expect(claims.isTaken('b', 'src/new.tsx')).toBe(true);
  });
});
