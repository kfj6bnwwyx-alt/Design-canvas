import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  appendOwnFile,
  keepLocalFilesOutOfGit,
  listOwnFolder,
  MAX_OWN_FILE,
  OwnFileTooLarge,
  readOwnFile,
  readProjectFile,
  removeOwnFile,
  setAsideOwnFile,
  writeOwnFile,
} from './ownFile.ts';

let root: string;
const inCanvas = (name: string) => path.join(root, '.canvas', name);

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-own-')));
  await fs.writeFile(path.join(root, '.env'), 'SECRET=1');
});

afterEach(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

describe('own files', () => {
  it('writes and reads back, leaving no temporary file', async () => {
    await writeOwnFile(root, inCanvas('a.json'), 'one');
    await writeOwnFile(root, inCanvas('a.json'), 'two');
    expect(await readOwnFile(root, inCanvas('a.json'))).toBe('two');
    expect(await listOwnFolder(root, path.join(root, '.canvas'))).toEqual(['a.json']);
  });

  it('reads nothing when there is no file', async () => {
    expect(await readOwnFile(root, inCanvas('none.json'))).toBeNull();
  });

  it("won't read through a link at the file", async () => {
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.symlink('../.env', inCanvas('leak.html'));
    expect(await readOwnFile(root, inCanvas('leak.html'))).toBeNull();
  });

  it("won't read, list or write through a linked folder", async () => {
    await fs.mkdir(path.join(root, 'elsewhere'));
    await fs.writeFile(path.join(root, 'elsewhere', 'a.json'), 'theirs');
    await fs.symlink('elsewhere', path.join(root, '.canvas'));
    expect(await readOwnFile(root, inCanvas('a.json'))).toBeNull();
    expect(await listOwnFolder(root, path.join(root, '.canvas'))).toEqual([]);
    await expect(writeOwnFile(root, inCanvas('a.json'), 'ours')).rejects.toThrow('is a link');
    await removeOwnFile(root, inCanvas('a.json'));
    expect(await fs.readFile(path.join(root, 'elsewhere', 'a.json'), 'utf8')).toBe('theirs');
  });

  it("makes no folders through a link it won't write through", async () => {
    await fs.mkdir(path.join(root, 'outside'));
    await fs.symlink('outside', path.join(root, '.canvas'));
    const file = path.join(root, '.canvas', 'drafts', 'a.html');
    await expect(writeOwnFile(root, file, 'x')).rejects.toThrow('is a link');
    await expect(appendOwnFile(root, file, 'x')).rejects.toThrow('is a link');
    expect(await fs.readdir(path.join(root, 'outside'))).toEqual([]);
  });

  it('finds no file at a folder standing in for one', async () => {
    await fs.mkdir(inCanvas('board.json'), { recursive: true });
    expect(await readOwnFile(root, inCanvas('board.json'))).toBeNull();
  });

  it('replaces a link at the file rather than writing through it', async () => {
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.symlink('../.env', inCanvas('a.json'));
    await writeOwnFile(root, inCanvas('a.json'), 'ours');
    expect(await fs.readFile(path.join(root, '.env'), 'utf8')).toBe('SECRET=1');
    expect(await readOwnFile(root, inCanvas('a.json'))).toBe('ours');
  });

  it('appends, and refuses to append through a link', async () => {
    await appendOwnFile(root, inCanvas('log'), 'a');
    await appendOwnFile(root, inCanvas('log'), 'b');
    expect(await readOwnFile(root, inCanvas('log'))).toBe('ab');
    await fs.symlink('../.env', inCanvas('link'));
    await expect(appendOwnFile(root, inCanvas('link'), 'c')).rejects.toThrow();
    expect(await fs.readFile(path.join(root, '.env'), 'utf8')).toBe('SECRET=1');
  });

  it('removes a link, not what it points to', async () => {
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.symlink('../.env', inCanvas('a.json'));
    await removeOwnFile(root, inCanvas('a.json'));
    expect(await listOwnFolder(root, path.join(root, '.canvas'))).toEqual([]);
    expect(await fs.readFile(path.join(root, '.env'), 'utf8')).toBe('SECRET=1');
  });
});

describe('setting aside and keeping out of git', () => {
  it('keeps what a file held beside it, out of the way', async () => {
    await writeOwnFile(root, inCanvas('board.json'), '<<<<<<< HEAD');
    expect(await setAsideOwnFile(root, inCanvas('board.json'))).toBe('.canvas/board.json.unreadable');
    expect(await readOwnFile(root, inCanvas('board.json'))).toBeNull();
    expect(await readOwnFile(root, inCanvas('board.json.unreadable'))).toBe('<<<<<<< HEAD');
  });

  it('never replaces a kept copy that says something else, and does not keep the same text twice', async () => {
    await writeOwnFile(root, inCanvas('board.json'), 'one');
    await setAsideOwnFile(root, inCanvas('board.json'));
    await writeOwnFile(root, inCanvas('board.json'), 'two');
    expect(await setAsideOwnFile(root, inCanvas('board.json'))).toBe('.canvas/board.json.2.unreadable');
    await writeOwnFile(root, inCanvas('board.json'), 'two');
    expect(await setAsideOwnFile(root, inCanvas('board.json'))).toBe('.canvas/board.json.2.unreadable');
    expect(await readOwnFile(root, inCanvas('board.json'))).toBeNull();
    expect(await readOwnFile(root, inCanvas('board.json.unreadable'))).toBe('one');
    expect(await readOwnFile(root, inCanvas('board.json.2.unreadable'))).toBe('two');
    expect(await readOwnFile(root, inCanvas('board.json.3.unreadable'))).toBeNull();
  });

  it("adds to a .gitignore that's there, and only what's missing", async () => {
    await writeOwnFile(root, inCanvas('.gitignore'), 'mine.txt\nedits.json');
    await keepLocalFilesOutOfGit(root);
    await keepLocalFilesOutOfGit(root);
    const lines = ((await readOwnFile(root, inCanvas('.gitignore'))) ?? '').split('\n');
    expect(lines).toContain('mine.txt');
    expect(lines).toContain('claude.json*');
    expect(lines.filter((l) => l === 'edits.json')).toHaveLength(1);
  });
});

describe('a file too large to read', () => {
  // Takes no room on disk, so a test can afford one that would stop the canvas if it were read.
  const sized = async (file: string, bytes: number) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '');
    await fs.truncate(file, bytes);
  };

  it("says so, rather than passing for no file, and reads one that's just small enough", async () => {
    await sized(inCanvas('a.json'), MAX_OWN_FILE + 1);
    await expect(readOwnFile(root, inCanvas('a.json'))).rejects.toThrow(OwnFileTooLarge);
    await sized(inCanvas('b.json'), 10);
    await expect(readOwnFile(root, inCanvas('b.json'), 10)).resolves.toHaveLength(10);
    await expect(readOwnFile(root, inCanvas('b.json'), 9)).rejects.toThrow('.canvas/b.json is too large');
  });

  it("does the same for the project's other files", async () => {
    const file = path.join(root, 'huge.css');
    await sized(file, MAX_OWN_FILE + 1);
    await expect(readProjectFile(file)).rejects.toThrow(OwnFileTooLarge);
    await fs.writeFile(file, 'small');
    await expect(readProjectFile(file)).resolves.toBe('small');
  });

  it('reads nothing of the project’s that isn’t a file, wherever a link leads', async () => {
    const link = path.join(root, 'index.html');
    await fs.symlink('/dev/zero', link);
    await expect(readProjectFile(link)).rejects.toThrow('not a file');
    await expect(readProjectFile(root)).rejects.toThrow('not a file');
    const pipe = path.join(root, 'pipe');
    execFileSync('mkfifo', [pipe]);
    await expect(readProjectFile(pipe)).rejects.toThrow('not a file');
  });

  it('still follows a link to one of the project’s files, and reads up to the most allowed', async () => {
    await fs.writeFile(path.join(root, 'real.css'), 'é2345');
    await fs.symlink('real.css', path.join(root, 'link.css'));
    await expect(readProjectFile(path.join(root, 'link.css'), 6)).resolves.toBe('é2345');
    await expect(readProjectFile(path.join(root, 'link.css'), 5)).rejects.toThrow(OwnFileTooLarge);
    await fs.writeFile(path.join(root, 'empty.css'), '');
    await expect(readProjectFile(path.join(root, 'empty.css'))).resolves.toBe('');
  });
});

describe('a file that is there but not readable', () => {
  it('says so, rather than passing for no file, which the next save would replace', async () => {
    await writeOwnFile(root, inCanvas('a.json'), 'mine');
    await fs.chmod(inCanvas('a.json'), 0o000);
    await expect(readOwnFile(root, inCanvas('a.json'))).rejects.toThrow();
    await fs.chmod(inCanvas('a.json'), 0o644);
  });
});
