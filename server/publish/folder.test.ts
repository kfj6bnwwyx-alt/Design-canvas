import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  checkOutFolder,
  foldersOf,
  isWrittenPath,
  MARKER,
  markerText,
  NO_JEKYLL,
  outFolderProblem,
  prepareOutFolder,
  writeOutFolder,
  writtenBefore,
} from './folder.ts';
import { Refused } from './refused.ts';

describe('outFolderProblem', () => {
  const project = '/work/site';
  const home = '/Users/ana';
  it('refuses the top of the disk, home, the project or what holds it, and .canvas', () => {
    expect(outFolderProblem('/', project, home)).toMatch(/top of the disk/);
    expect(outFolderProblem(home, project, home)).toMatch(/home/);
    expect(outFolderProblem('/Users', project, home)).toMatch(/home/);
    expect(outFolderProblem(project, project, home)).toMatch(/project/);
    expect(outFolderProblem('/work', project, home)).toMatch(/project/);
    expect(outFolderProblem('/work/site/.canvas', project, home)).toMatch(/\.canvas/);
    expect(outFolderProblem('/work/site/.canvas/out', project, home)).toMatch(/\.canvas/);
  });

  it('takes a folder in the project or beside it', () => {
    expect(outFolderProblem('/work/site/published', project, home)).toBeNull();
    expect(outFolderProblem('/work/site-board', project, home)).toBeNull();
  });
});

describe('the marker', () => {
  it('lists only plain paths inside the folder', () => {
    const text = markerText(['index.html', 'drafts/a.html', '../x', '/etc/passwd', 'a/./b', MARKER, 'a\\b', '']);
    expect(writtenBefore(text)).toEqual(['index.html', 'drafts/a.html']);
    expect(writtenBefore('not json')).toBeNull();
    expect(writtenBefore('{"version":2,"files":[]}')).toBeNull();
    expect(isWrittenPath('shots/f_a.png')).toBe(true);
  });

  it('gives the folders deepest first', () => {
    expect(foldersOf(['a/b/c.txt', 'a/d.txt', 'e.txt'])).toEqual(['a/b', 'a']);
  });
});

describe('the folder on disk', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'publish-'));
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const out = () => path.join(dir, 'out');

  it('creates a new folder and writes the files, the marker and .nojekyll', async () => {
    expect(await prepareOutFolder(out())).toBeNull();
    await writeOutFolder(
      out(),
      new Map([
        ['index.html', 'hi'],
        ['drafts/a.html', 'a'],
      ]),
    );
    expect((await fs.readdir(out())).sort()).toEqual([MARKER, NO_JEKYLL, 'drafts', 'index.html'].sort());
    expect(writtenBefore(await fs.readFile(path.join(out(), MARKER), 'utf8'))).toEqual([
      'index.html',
      'drafts/a.html',
      NO_JEKYLL,
    ]);
  });

  it('refuses a folder with files of someone else’s, and changes nothing', async () => {
    await fs.mkdir(out());
    await fs.writeFile(path.join(out(), 'notes.txt'), 'mine');
    expect(await checkOutFolder(out())).toMatch(/aren't from publishing/);
    expect(await prepareOutFolder(out())).toMatch(/aren't from publishing/);
    expect(await fs.readdir(out())).toEqual(['notes.txt']);
  });

  it('replaces only what the last publish wrote', async () => {
    await prepareOutFolder(out());
    await writeOutFolder(
      out(),
      new Map([
        ['index.html', 'one'],
        ['shots/f_a.png', 'png'],
      ]),
    );
    await fs.writeFile(path.join(out(), 'CNAME'), 'board.example.com');
    expect(await prepareOutFolder(out())).toBeNull();
    expect((await fs.readdir(out())).sort()).toEqual(['CNAME', MARKER].sort());
    await writeOutFolder(out(), new Map([['index.html', 'two']]));
    expect(await fs.readFile(path.join(out(), 'index.html'), 'utf8')).toBe('two');
    expect(await fs.readFile(path.join(out(), 'CNAME'), 'utf8')).toBe('board.example.com');
  });

  it('removes nothing through a link out of the folder', async () => {
    const elsewhere = path.join(dir, 'elsewhere');
    await fs.mkdir(elsewhere);
    await fs.writeFile(path.join(elsewhere, 'keep.png'), 'keep');
    await fs.mkdir(out());
    await fs.symlink(elsewhere, path.join(out(), 'shots'));
    await fs.writeFile(path.join(out(), MARKER), markerText(['shots/keep.png']));
    expect(await prepareOutFolder(out())).toBeNull();
    expect(await fs.readFile(path.join(elsewhere, 'keep.png'), 'utf8')).toBe('keep');
  });

  it('writes over nothing of the person’s own', async () => {
    await prepareOutFolder(out());
    await fs.writeFile(path.join(out(), 'CNAME'), 'mine');
    await expect(writeOutFolder(out(), new Map([['CNAME', 'ours']]))).rejects.toThrow(Refused);
    expect(await fs.readFile(path.join(out(), 'CNAME'), 'utf8')).toBe('mine');
  });

  const marker = async () => writtenBefore(await fs.readFile(path.join(out(), MARKER), 'utf8'));
  const publishTo = async (files: [string, string][]) => {
    const problem = await prepareOutFolder(out(), [...files.map(([n]) => n), NO_JEKYLL]);
    if (problem) throw new Refused(problem);
    await writeOutFolder(out(), new Map(files));
  };

  it('refuses a publish that would write over a file of the person’s own before changing anything', async () => {
    await publishTo([['index.html', 'one']]);
    await fs.writeFile(path.join(out(), 'robots.txt'), 'mine');
    const refused = publishTo([
      ['index.html', 'two'],
      ['robots.txt', 'ours'],
    ]);
    await expect(refused).rejects.toThrow(Refused);
    await expect(refused).rejects.toThrow(/robots\.txt is there already/);
    expect(await marker()).not.toContain('robots.txt');
    expect(await fs.readFile(path.join(out(), 'index.html'), 'utf8')).toBe('one');
    await publishTo([['index.html', 'three']]);
    expect(await fs.readFile(path.join(out(), 'robots.txt'), 'utf8')).toBe('mine');
  });

  it('lists in the marker only what it has written, at every moment', async () => {
    await prepareOutFolder(out());
    const broken = 42 as unknown as string; // writing this throws
    const files = new Map([
      ['index.html', 'hi'],
      ['board.json', broken],
      ['shots/a.png', 'png'],
    ]);
    await expect(writeOutFolder(out(), files)).rejects.toThrow();
    expect(await marker()).toEqual(['index.html']);
  });

  it('writes nothing through a folder that is a link out of it, and says so', async () => {
    const elsewhere = path.join(dir, 'elsewhere');
    await fs.mkdir(elsewhere);
    await fs.mkdir(out());
    await fs.writeFile(path.join(out(), MARKER), markerText([]));
    await fs.symlink(elsewhere, path.join(out(), 'assets'));
    expect(await prepareOutFolder(out(), ['assets/viewer.js'])).toMatch(/assets is a link/);
    await expect(writeOutFolder(out(), new Map([['assets/viewer.js', 'js']]))).rejects.toThrow(Refused);
    await fs.mkdir(path.join(out(), 'shots'));
    await fs.symlink(elsewhere, path.join(out(), 'shots', 'deep'));
    await expect(writeOutFolder(out(), new Map([['shots/deep/a.png', 'png']]))).rejects.toThrow(/link/);
    expect(await fs.readdir(elsewhere)).toEqual([]);
  });

  it('replaces a marker that is a link, rather than writing through it', async () => {
    const elsewhere = path.join(dir, 'elsewhere.txt');
    await fs.writeFile(elsewhere, 'keep');
    await fs.mkdir(out());
    await fs.symlink(elsewhere, path.join(out(), MARKER));
    await writeOutFolder(out(), new Map([['index.html', 'hi']])).catch(() => {});
    expect(await fs.readFile(elsewhere, 'utf8')).toBe('keep');
  });
});
