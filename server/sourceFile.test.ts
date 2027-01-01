import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refuseWritesIn } from './ownFile.ts';
import * as sourceFile from './sourceFile.ts';
import { hashOf, MAX_SOURCE_FILE, readSourceFile, swapInSourceFile } from './sourceFile.ts';

const CARD = 'export const Card = () => <div className="card p-4 m-2">Hi</div>;\n';
let root: string;
const at = (rel: string) => path.join(root, rel);

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-source-')));
  await fs.mkdir(at('src'));
  await fs.writeFile(at('src/Card.tsx'), CARD);
});

afterEach(async () => {
  vi.restoreAllMocks();
  refuseWritesIn(root, false);
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** What the file holds, by its hash (comparing 2 MB byte by byte takes seconds), and the names beside it. */
const seen = async (rel: string) => ({
  hash: hashOf(await fs.readFile(at(rel))),
  names: await fs.readdir(path.dirname(at(rel))),
});

const swapP4 = (text: string, to = 'p-6') => ({ offset: text.indexOf('p-4'), from: 'p-4', to });

/** Swap `p-4` in a file as someone does who has just read these bytes. */
const swapIn = (rel: string, text: string, to?: string) =>
  swapInSourceFile(root, rel, hashOf(Buffer.from(text)), [swapP4(text, to)]);

describe('swapping a class', () => {
  it('changes that class and nothing else, leaving no temporary file', async () => {
    const answer = await swapIn('src/Card.tsx', CARD);
    const after = await seen('src/Card.tsx');
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe(CARD.replace('p-4', 'p-6'));
    expect(after.names).toEqual(['Card.tsx']);
    expect(answer).toEqual({ hash: after.hash });
  });

  it('swaps several in one go, in any order, and back with the hash it gave', async () => {
    const m2 = { offset: CARD.indexOf('m-2'), from: 'm-2', to: 'm-10' };
    const there = await swapInSourceFile(root, 'src/Card.tsx', hashOf(Buffer.from(CARD)), [m2, swapP4(CARD, 'p-12')]);
    const text = CARD.replace('p-4 m-2', 'p-12 m-10');
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe(text);
    if (!('hash' in there)) throw new Error('refused');
    await swapInSourceFile(root, 'src/Card.tsx', there.hash, [
      { offset: text.indexOf('p-12'), from: 'p-12', to: 'p-4' },
      { offset: text.indexOf('m-10'), from: 'm-10', to: 'm-2' },
    ]);
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe(CARD);
  });

  it("keeps the file's permissions", async () => {
    await fs.chmod(at('src/Card.tsx'), 0o664);
    await swapIn('src/Card.tsx', CARD);
    expect((await fs.stat(at('src/Card.tsx'))).mode & 0o777).toBe(0o664);
  });

  it.each([
    ['CR LF line ends', '<div\r\n  class="p-4"\r\n>é</div>\r\n'],
    ['a byte-order mark', '\uFEFF<p>é 😀</p><div class="p-4">'],
    ['mixed line ends and no last one', '<a>\r\n<b>\n<div class="x\r\n p-4\ty">'],
  ])('leaves %s as they were', async (_name, text) => {
    await fs.writeFile(at('src/page.html'), text);
    expect(await swapIn('src/page.html', text)).toHaveProperty('hash');
    expect(await fs.readFile(at('src/page.html'))).toEqual(Buffer.from(text.replace('p-4', 'p-6')));
  });
});

/** A swap that must be refused with `why`, the file as it was. */
async function refuses(rel: string, why: string, hash: string, swaps: sourceFile.PlacedSwap[]) {
  const before = await seen(rel);
  expect(await swapInSourceFile(root, rel, hash, swaps)).toEqual({ refused: why });
  expect(await seen(rel)).toEqual(before);
}

describe('what it will not write', () => {
  const hash = hashOf(Buffer.from(CARD));
  const offset = CARD.indexOf('p-4');

  it.each(['page.cshtml', 'Card.razor', 'home.blade.php'])('a class with an `@`, which is code, in %s', async (rel) => {
    await fs.writeFile(at(rel), CARD);
    await refuses(rel, 'at', hash, [{ offset, from: 'p-4', to: 'p-@if' }]);
    expect(await swapInSourceFile(root, rel, hash, [{ offset, from: 'p-4', to: 'p-6' }])).toHaveProperty('hash');
  });

  it('a file that changed since it was read', async () => {
    await fs.writeFile(at('src/Card.tsx'), `${CARD}// more\n`);
    await refuses('src/Card.tsx', 'changed', hash, [swapP4(CARD)]);
  });

  it('a file that changes while the new one is being made', async () => {
    const chmod = fs.chmod;
    vi.spyOn(fs, 'chmod').mockImplementationOnce(async (file, mode) => {
      await chmod(file, mode);
      await fs.writeFile(at('src/Card.tsx'), 'theirs');
    });
    expect(await swapIn('src/Card.tsx', CARD)).toEqual({ refused: 'changed' });
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe('theirs');
    expect(await fs.readdir(at('src'))).toEqual(['Card.tsx']);
  });

  it.each([
    ['an offset that holds something else', [{ offset: offset + 1, from: 'p-4', to: 'p-6' }]],
    ['part of a class', [{ offset: CARD.indexOf('card'), from: 'car', to: 'car-x' }]],
    ['an offset out of the file', [{ offset: 9999, from: 'p-4', to: 'p-6' }]],
    ['an offset that is no number', [{ offset: Number.NaN, from: 'p-4', to: 'p-6' }]],
    ['a quote in the new class', [{ offset, from: 'p-4', to: 'p-6"onclick' }]],
    ['a space in the new class', [{ offset, from: 'p-4', to: 'p-6 m-1' }]],
    ['an expression', [{ offset, from: 'p-4', to: 'p-$' + '{x}' }]],
    ['no class at all', [{ offset, from: 'p-4', to: '' }]],
    ['a class of another utility', [{ offset, from: 'p-4', to: 'hidden' }]],
    ['text that is no class', [{ offset: CARD.indexOf('='), from: '=', to: 'p-4' }]],
    ['the same place twice', [swapP4(CARD), swapP4(CARD, 'p-8')]],
    ['one good and one bad', [swapP4(CARD), { offset: 3, from: 'm-2', to: 'm-4' }]],
    ['nothing', []],
  ])('%s', async (_name, swaps) => {
    await refuses('src/Card.tsx', 'swap', hash, swaps);
  });

  it('two swaps that overlap', async () => {
    const text = '<div class="p-4">';
    await fs.writeFile(at('src/page.html'), text);
    // `-4` is no whole class, and lies inside the other.
    const inner = { offset: text.indexOf('-4'), from: '-4', to: '-6' };
    await refuses('src/page.html', 'swap', hashOf(Buffer.from(text)), [swapP4(text), inner]);
  });

  it("text that isn't UTF-8", async () => {
    const bytes = Buffer.concat([Buffer.from('<div class="p-4">'), Buffer.from([0xe9, 0xff])]);
    await fs.writeFile(at('src/old.html'), bytes);
    await refuses('src/old.html', 'encoding', hashOf(bytes), [{ offset: 12, from: 'p-4', to: 'p-6' }]);
  });

  it('a file over the limit', async () => {
    const text = `<div class="p-4">${' '.repeat(MAX_SOURCE_FILE)}`;
    await fs.writeFile(at('src/big.html'), text);
    await refuses('src/big.html', 'size', hashOf(Buffer.from(text)), [swapP4(text)]);
  });

  it.skipIf(process.getuid?.() === 0)('a read-only file, which replacing would get round', async () => {
    await fs.chmod(at('src/Card.tsx'), 0o444);
    await refuses('src/Card.tsx', 'readOnly', hash, [swapP4(CARD)]);
  });
});

describe('where it will not go', () => {
  it.each([
    '../outside.tsx',
    'src/../src/Card.tsx',
    './src/Card.tsx',
    'src//Card.tsx',
    'src\\Card.tsx',
    'src/Card.tsx\0.tsx',
    '',
    '.canvas/drafts/a.html',
    '.git/hooks/a.js',
    '.GIT/hooks/a.js',
    'src/.hidden.tsx',
    'node_modules/pkg/a.js',
    'packages/a/Node_Modules/pkg/a.js',
    '.env',
    'src/styles.css',
    'package.json',
    'Makefile',
  ])('%j', async (rel) => {
    expect(await readSourceFile(root, rel)).toEqual({ refused: 'path' });
    expect(await swapInSourceFile(root, rel, '', [])).toEqual({ refused: 'path' });
  });

  it('an absolute path, though it is of the project', async () => {
    expect(await readSourceFile(root, at('src/Card.tsx'))).toEqual({ refused: 'path' });
  });

  it('a file that is not there, or a folder', async () => {
    await fs.mkdir(at('src/folder.tsx'));
    expect(await readSourceFile(root, 'src/None.tsx')).toEqual({ refused: 'missing' });
    expect(await readSourceFile(root, 'src/folder.tsx')).toEqual({ refused: 'missing' });
  });

  it('a linked file or folder, inside the project or out of it', async () => {
    const outside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-outside-')));
    await fs.writeFile(path.join(outside, 'Card.tsx'), CARD);
    await fs.symlink(path.join(outside, 'Card.tsx'), at('src/Linked.tsx'));
    await fs.symlink(outside, at('linked'));
    await fs.symlink('src', at('same'));
    for (const rel of ['src/Linked.tsx', 'linked/Card.tsx', 'same/Card.tsx']) {
      expect(await swapIn(rel, CARD)).toEqual({ refused: 'missing' });
    }
    expect(await fs.readFile(path.join(outside, 'Card.tsx'), 'utf8')).toBe(CARD);
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe(CARD);
    expect((await fs.lstat(at('src/Linked.tsx'))).isSymbolicLink()).toBe(true);
    await fs.rm(outside, { recursive: true, force: true });
  });

  it('a project the canvas was told to write nothing in', async () => {
    refuseWritesIn(root);
    expect(await swapIn('src/Card.tsx', CARD)).toEqual({ refused: 'root' });
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe(CARD);
  });

  it('a home folder or a filesystem root', async () => {
    vi.spyOn(os, 'homedir').mockReturnValue(root);
    expect(await swapIn('src/Card.tsx', CARD)).toEqual({ refused: 'root' });
    expect(await readSourceFile(path.parse(root).root, 'src/Card.tsx')).toEqual({ refused: 'root' });
    expect(await fs.readFile(at('src/Card.tsx'), 'utf8')).toBe(CARD);
  });
});

it('has no other way in: two functions touch a file, and neither takes text to write', () => {
  const functions = Object.entries(sourceFile).filter(([, v]) => typeof v === 'function');
  expect(functions.map(([name]) => name).sort()).toEqual([
    'hashOf',
    'isSourceName',
    'readSourceFile',
    'swapInSourceFile',
  ]);
});
