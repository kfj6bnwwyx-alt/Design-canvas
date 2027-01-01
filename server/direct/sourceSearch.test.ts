import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashOf } from '../sourceFile.ts';
import { wantedOf } from './candidates.ts';
import { type Budget, isSearched, searchSource } from './sourceSearch.ts';

let root: string;
let others: string[];
/** Time enough on a busy machine: what a test asks of the clock, it says. */
const ROOMY: Budget = { files: 5000, bytes: 1024 * 1024, ms: 60_000 };

const put = async (rel: string, text: string | Buffer, base = root) => {
  await fs.mkdir(path.dirname(path.join(base, rel)), { recursive: true });
  await fs.writeFile(path.join(base, rel), text);
};
const elsewhere = async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-else-')));
  others.push(dir);
  return dir;
};
const search = (budget: Partial<Budget> = {}, now?: () => number) =>
  searchSource(root, CARD_WANTED, { ...ROOMY, ...budget }, now);
const CARD_WANTED = wantedOf({ classes: 'card p-4', html: '<div class="card p-4">', text: 'Hi' }, ['p-4']);

const CARD = '// é\nexport const Card = () => (\n  <div className="p-4 card">Hi</div>\n);\n';

beforeEach(async () => {
  others = [];
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-search-')));
  await put('package.json', '{}');
  await put('src/a/b/c/d/e/f/g/h/i/Card.tsx', CARD);
});

afterEach(async () => {
  for (const dir of [root, ...others])
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('the one place', () => {
  it('is found however deep, with its line, tag, classes and hash', async () => {
    await put('src/Other.tsx', '<div className="card p-40">');
    expect(await search()).toEqual({
      count: 1,
      conditional: false,
      incomplete: null,
      sole: {
        file: 'src/a/b/c/d/e/f/g/h/i/Card.tsx',
        hash: hashOf(Buffer.from(CARD)),
        line: 3,
        kind: 'list',
        classes: [
          { name: 'p-4', offset: CARD.indexOf('p-4') },
          { name: 'card', offset: CARD.indexOf('card"') },
        ],
        tag: 'div',
        commented: false,
        generated: null,
        unwritable: null,
      },
    });
  });

  it('is not looked for in packages, builds and hidden folders', async () => {
    for (const dir of ['node_modules/x', 'dist', 'build', '.next/server', '.canvas/drafts']) {
      await put(`${dir}/a.js`, '<div class="card p-4">');
    }
    await put('src/node_modules/y/a.js', '<div class="card p-4">');
    expect(await search()).toMatchObject({ count: 1, incomplete: null });
  });
});

describe('what a build makes', () => {
  const BUILT = [
    'dist/a.js',
    'dist-next/_app/a.js',
    'app/dist-share/index.html',
    'build-prod/a.html',
    'out-tsc/a.js',
    '_site/index.html',
    'www/deep/index.html',
    'made.html',
    'src/a.js',
    'src/b.min.js',
  ];

  beforeEach(async () => {
    await put('.gitignore', 'www/\nmade.html\n');
    await put('src/a.ts', '');
    await put('src/b.js', '');
  });

  it('is no other place, however many copies of the list are in it, and nothing is said to be missed', async () => {
    for (const file of BUILT) await put(file, '<p class="card p-4">');
    expect(await search()).toMatchObject({
      count: 1,
      incomplete: null,
      sole: { file: expect.stringContaining('Card') },
    });
  });

  it('is never the place', async () => {
    await fs.rm(path.join(root, 'src/a/b'), { recursive: true });
    for (const file of BUILT) await put(file, '<div class="card p-4">');
    expect(await search()).toMatchObject({ count: 0, incomplete: null, sole: null });
  });

  it('takes nothing of the search’s budget', async () => {
    for (let i = 0; i < 20; i++) await put(`dist-next/${i}.js`, '<p class="card p-4">');
    expect(await search({ files: 4 })).toMatchObject({ count: 1, incomplete: null });
  });

  it('may be linked to, and hides nothing', async () => {
    await put('dist-next/a.js', '');
    await fs.symlink('../dist-next', path.join(root, 'src/latest'));
    expect(await search()).toMatchObject({ count: 1, incomplete: null });
  });

  it('is not a page or a package that is only named like one', async () => {
    await put('src/app/out-of-stock/page.tsx', '<p className="card p-4">');
    await put('packages/build-tools/a.tsx', '<p className="card p-4">');
    expect((await search()).count).toBe(3);
  });

  it('is said of a project whose own folder is named for one', async () => {
    const dist = path.join(await elsewhere(), 'dist');
    await put('index.html', '<div class="card p-4">', dist);
    expect((await searchSource(dist, CARD_WANTED, ROOMY)).sole?.generated).toContain('named dist');
  });
});

describe('a helper’s string', () => {
  beforeEach(() => fs.rm(path.join(root, 'src'), { recursive: true }));

  it('is the one place, wherever its call is', async () => {
    const text = "const x = 1;\nexport const Card = (p) => <div className={cn('p-4', p.className)} />;\n";
    await put('src/Card.tsx', text);
    expect(await search()).toMatchObject({
      count: 1,
      sole: { file: 'src/Card.tsx', line: 2, kind: 'helper', classes: [{ name: 'p-4', offset: text.indexOf('p-4') }] },
    });
    await put('src/Other.tsx', "const other = 'p-4';");
    expect(await search()).toMatchObject({ count: 2, sole: null });
  });

  it('is none where a condition gives the class, in any file', async () => {
    await put('src/Card.tsx', "<div className={cn('p-4', x)} />");
    await put('src/Other.tsx', "<div className={cn('card', on && 'p-4')} />");
    expect(await search()).toMatchObject({ conditional: true, sole: null });
  });
});

describe('another place', () => {
  it.each([
    ['another attribute', 'src/B.vue', '<p class="card p-4">'],
    ['a helper’s argument', 'src/B.tsx', "cn('card p-4', className)"],
    ['a constant', 'src/B.ts', 'const card = `card p-4`;'],
    ['a file only read', 'README.md', '`<p class="card p-4">`'],
  ])('is counted: %s', async (_name, file, text) => {
    await put(file, text);
    expect(await search()).toEqual({ count: 2, conditional: false, incomplete: null, sole: null });
  });

  it('is counted twice in one file', async () => {
    await put('src/B.html', '<p class="card p-4"></p><p class="p-4 card">');
    expect((await search()).count).toBe(3);
  });
});

describe('the one place, when it is no place to write', () => {
  beforeEach(() => fs.rm(path.join(root, 'src'), { recursive: true }));

  it('names no folder outside the project', async () => {
    const pkg = await elsewhere();
    await put('package.json', '{"name":"ui"}', pkg);
    await put('Card.tsx', CARD, pkg);
    await put('package.json', '{"dependencies":{"ui":"*"}}');
    await fs.mkdir(path.join(root, 'node_modules'));
    await fs.symlink(pkg, path.join(root, 'node_modules/ui'));
    const found = await search();
    expect(found).toMatchObject({ count: 1, incomplete: null, sole: { file: null } });
    expect(JSON.stringify(found)).not.toContain(pkg);
  });

  it('says the guard would not write it', async () => {
    await put('README.md', '<p class="card p-4">');
    expect((await search()).sole).toMatchObject({ file: 'README.md', unwritable: 'path' });
  });
});

describe('a search that may have missed a place', () => {
  it('is not certain past its number of files', async () => {
    await put('src/B.tsx', '');
    expect(await search({ files: 1 })).toMatchObject({ incomplete: 'tooMuch' });
    expect(await search({ files: 2 })).toMatchObject({ count: 1, incomplete: null });
  });

  it('is not certain past its bytes', async () => {
    expect(await search({ bytes: CARD.length - 1 })).toMatchObject({ incomplete: 'tooMuch' });
  });

  it('is not certain past its time', async () => {
    let at = 0;
    expect(await search({ ms: 5 }, () => at++)).toMatchObject({ incomplete: 'tooMuch' });
  });

  it('is not certain where the .gitignore takes too long to match, as a build’s file may be among them', async () => {
    const rules = Array.from({ length: 500 }, (_, i) => `${'*a?'.repeat(4)}${'a'.repeat(170)}${i}`);
    await put('.gitignore', rules.join('\n'));
    for (let i = 0; i < 8; i++) await put(`f${i}/${`${'a'.repeat(200)}/`.repeat(4)}x.txt`, '');
    expect(await search()).toMatchObject({ incomplete: 'tooMuch' });
  });

  it('is not certain with a file that has the class and is too large to go through', async () => {
    const large = ' '.repeat(8 * 1024 * 1024);
    await put('src/large.js', `${large}"card p-4"`);
    expect(await search({ bytes: 64 * 1024 * 1024 })).toMatchObject({ count: 1, incomplete: 'unread' });
    await put('src/large.js', large);
    expect(await search({ bytes: 64 * 1024 * 1024 })).toMatchObject({ count: 1, incomplete: null });
  });

  it("is not certain with a file that has the class and isn't UTF-8", async () => {
    await put('old.html', Buffer.concat([Buffer.from('<p class="p-4 '), Buffer.from([0xe9, 0x22])]));
    expect(await search()).toMatchObject({ count: 1, incomplete: 'unread' });
    await put('old.html', Buffer.from([0xe9]));
    expect(await search()).toMatchObject({ incomplete: null });
  });

  it.skipIf(process.getuid?.() === 0)('is not certain with a file or folder it may not read', async () => {
    await put('src/closed/B.tsx', '');
    await fs.chmod(path.join(root, 'src/closed'), 0);
    const found = await search();
    await fs.chmod(path.join(root, 'src/closed'), 0o755);
    expect(found).toMatchObject({ incomplete: 'unread' });
  });

  it('is not certain with a link out of the project, and is with one inside it or to nothing', async () => {
    await fs.symlink('src', path.join(root, 'same'));
    await fs.symlink('nowhere', path.join(root, 'broken'));
    expect(await search()).toMatchObject({ count: 1, incomplete: null });
    await fs.symlink(await elsewhere(), path.join(root, 'src/shared'));
    expect(await search()).toMatchObject({ incomplete: 'link' });
  });

  it('is not certain with a link to a folder of the project that is not searched', async () => {
    await put('node_modules/ui/B.tsx', CARD);
    await fs.symlink('../node_modules/ui', path.join(root, 'src/ui'));
    expect(await search()).toMatchObject({ incomplete: 'link' });
  });
});

it('searches templates and scripts, and what only may hold a class list, never styles or data', () => {
  const searched = ['a.tsx', 'src/b.vue', 'c.html', 'README.md', 'd.pug', 'e.py'];
  const not = ['a.css', 'package.json', 'dist/a.js', '.git/a.js', 'node_modules/a/b.js', 'a.png'];
  expect([...searched, ...not].filter(isSearched)).toEqual(searched);
});
