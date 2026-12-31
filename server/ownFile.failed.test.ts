import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocFiles } from './documents.ts';
import { DraftFiles } from './drafts.ts';
import { clearStaleTemporaries, keepLocalFilesOutOfGit, readOwnFile, writeOwnFile } from './ownFile.ts';

const UUID = '3f2b8c1e-9d4a-4f6b-8a1c-0123456789ab';
let root: string;
const inCanvas = (...name: string[]) => path.join(root, '.canvas', ...name);
const names = async (...dir: string[]) => (await fs.readdir(inCanvas(...dir))).sort();

/** A file as a canvas that went down part way left it, last written this many minutes ago. */
async function left(minutes: number, ...name: string[]): Promise<void> {
  await fs.mkdir(path.dirname(inCanvas(...name)), { recursive: true });
  await fs.writeFile(inCanvas(...name), 'half');
  const at = new Date(Date.now() - minutes * 60_000);
  await fs.utimes(inCanvas(...name), at, at);
}

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-failed-')));
  await writeOwnFile(root, inCanvas('board.json'), 'before');
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.chmod(inCanvas(), 0o755).catch(() => {});
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('a write', () => {
  it('keeps who may read the file, one closed to others above all', async () => {
    await fs.chmod(inCanvas('board.json'), 0o600);
    await writeOwnFile(root, inCanvas('board.json'), 'after');
    expect((await fs.stat(inCanvas('board.json'))).mode & 0o777).toBe(0o600);
    expect(await readOwnFile(root, inCanvas('board.json'))).toBe('after');
  });
});

describe('a write that fails', () => {
  it('leaves the old file whole and nothing beside it when the disk fills part way', async () => {
    const write = fs.writeFile;
    vi.spyOn(fs, 'writeFile').mockImplementationOnce(async (file, text, options) => {
      await write(file, String(text).slice(0, 3), options);
      throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    });
    await expect(writeOwnFile(root, inCanvas('board.json'), 'after')).rejects.toThrow('no space');
    expect(await readOwnFile(root, inCanvas('board.json'))).toBe('before');
    expect(await names()).toEqual(['board.json']);
  });

  it('leaves nothing where a folder has the file’s name', async () => {
    await fs.mkdir(inCanvas('fits.json'));
    await expect(writeOwnFile(root, inCanvas('fits.json'), 'x')).rejects.toThrow();
    expect(await names()).toEqual(['board.json', 'fits.json']);
  });

  it('leaves the old file whole in a folder that can’t be written to', async () => {
    await fs.chmod(inCanvas(), 0o555);
    await expect(writeOwnFile(root, inCanvas('board.json'), 'after')).rejects.toThrow();
    expect(await readOwnFile(root, inCanvas('board.json'))).toBe('before');
    expect(await names()).toEqual(['board.json']);
  });

  it('says why it failed even where what it wrote can’t be taken away', async () => {
    vi.spyOn(fs, 'rename').mockRejectedValueOnce(new Error('the rename failed'));
    vi.spyOn(fs, 'rm').mockRejectedValueOnce(new Error('the removal failed'));
    await expect(writeOwnFile(root, inCanvas('board.json'), 'after')).rejects.toThrow('the rename failed');
  });
});

describe('what a canvas that went down left', () => {
  it('is taken away in every folder of the canvas, and nothing else is', async () => {
    await left(5, `board.json.${UUID}.tmp`);
    await left(5, 'docs', `brief.md.${UUID}.tmp`);
    await left(5, 'drafts', '.removed', `old.html.${UUID}.tmp`);
    await left(5, 'notes.tmp');
    await left(5, 'docs', 'brief.md');
    await clearStaleTemporaries(root);
    expect(await names()).toEqual(['board.json', 'docs', 'drafts', 'notes.tmp']);
    expect(await names('docs')).toEqual(['brief.md']);
    expect(await names('drafts', '.removed')).toEqual([]);
  });

  it('is left while it may be another canvas’s, writing now', async () => {
    await left(0, `board.json.${UUID}.tmp`);
    await clearStaleTemporaries(root);
    expect(await names()).toContain(`board.json.${UUID}.tmp`);
  });

  it('is never looked for through a link, nor a link or a folder taken for one', async () => {
    await fs.mkdir(path.join(root, 'theirs'));
    await fs.writeFile(path.join(root, 'theirs', `a.${UUID}.tmp`), 'theirs');
    await fs.utimes(path.join(root, 'theirs', `a.${UUID}.tmp`), 0, 0);
    await fs.symlink('../theirs', inCanvas('docs'));
    await fs.mkdir(inCanvas(`folder.${UUID}.tmp`));
    await clearStaleTemporaries(root);
    expect(await fs.readdir(path.join(root, 'theirs'))).toEqual([`a.${UUID}.tmp`]);
    expect(await names()).toContain(`folder.${UUID}.tmp`);
  });

  it('needs no folder of the canvas’s', async () => {
    await fs.rm(inCanvas(), { recursive: true });
    await clearStaleTemporaries(root);
    await fs.symlink('/', inCanvas());
    await clearStaleTemporaries(root);
  });

  it('is no document and no draft, and stays out of git', async () => {
    await left(0, 'docs', `brief.md.${UUID}.tmp`);
    await left(0, 'drafts', `home.html.${UUID}.tmp`);
    expect((await new DocFiles(root).list()).map((d) => d.slug)).toEqual([]);
    expect(await new DraftFiles(root).list()).toEqual([]);
    await keepLocalFilesOutOfGit(root);
    expect(await fs.readFile(inCanvas('.gitignore'), 'utf8')).toMatch(/^\*\.tmp$/m);
  });
});
