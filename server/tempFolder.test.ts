import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isInTempFolder, isUnderTmp } from './tempFolder.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-temp-')));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

describe('isInTempFolder', () => {
  it('is true for a folder in the system temp folder, and for the folder itself', async () => {
    expect(isInTempFolder(dir)).toBe(true);
    expect(isInTempFolder(os.tmpdir())).toBe(true);
  });

  it('is true for the usual cleared folders, through their links', () => {
    expect(isInTempFolder('/tmp/some-project')).toBe(true);
    expect(isInTempFolder('/private/tmp/some-project')).toBe(true);
    expect(isInTempFolder('/var/tmp/some-project')).toBe(true);
    expect(isInTempFolder('/var/folders/ab/cd/T/some-project')).toBe(true);
  });

  it('is true when the way in is a link into the temp folder', async () => {
    const outside = await fs.mkdtemp(path.join(process.cwd(), 'canvas-link-'));
    try {
      const link = path.join(outside, 'to-temp');
      await fs.symlink(dir, link);
      expect(isInTempFolder(link)).toBe(true);
    } finally {
      await fs.rm(outside, { recursive: true, force: true });
    }
  });

  it('is false for a project anywhere else, and for a folder only named like a temp one', () => {
    expect(isInTempFolder('/Users/someone/Code/app')).toBe(false);
    expect(isInTempFolder('/home/someone/tmp')).toBe(false);
    expect(isInTempFolder('/tmpfiles/app')).toBe(false);
    expect(isInTempFolder('/', '/nowhere-at-all')).toBe(false);
  });
});

describe('isUnderTmp', () => {
  it('is for /tmp alone: the folder $TMPDIR names on a Mac is not one Codex leaves readable', () => {
    expect(isUnderTmp('/tmp/some-project')).toBe(true);
    expect(isUnderTmp('/private/tmp/some-project')).toBe(true);
    expect(isUnderTmp('/var/folders/ab/cd/T/some-project')).toBe(false);
  });
});
