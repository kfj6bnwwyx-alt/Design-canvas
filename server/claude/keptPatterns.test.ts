import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keptFromCommands } from './command.ts';
import { BUILDS_WRITE, FOLDERS, NAMES } from './runsOutside.ts';
import { SECRET_FILES } from './secretFiles.ts';

let root: string;
let closed: (at: string) => boolean;

/** A rule as Claude Code 2.1.316 reads it: a path, or a pattern, with all under it, whatever the case. */
const asRegExp = (rule: string) =>
  new RegExp(
    `^${rule
      .replace(/[.^$+{}()|\\]/g, '\\$&')
      .replaceAll('**/', '\0')
      .replaceAll('*', '[^/]*')
      .replaceAll('?', '[^/]')
      .replaceAll('\0', '(.*/)?')}(/.*)?$`,
    'i',
  );

const write = (at: string, text = '{}') => {
  fs.mkdirSync(path.dirname(path.join(root, at)), { recursive: true });
  fs.writeFileSync(path.join(root, at), text);
};

const lookAgain = () => {
  const rules = keptFromCommands(root, 'darwin').map(asRegExp);
  closed = (at) => rules.some((rule) => rule.test(path.join(root, at)));
};

beforeAll(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-patterns-')));
  write('package.json', '{"workspaces":["packages/*","libs/ui/*"]}');
  write('packages/a/package.json');
  write('site/package.json');
  write('src/a.ts');
  write('.git/config', '[core]\n\thooksPath = tools/hooks\n');
  lookAgain();
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const isClosed = (names: string[]) => names.filter((at) => !closed(at));
const isOpen = (names: string[]) => names.filter((at) => closed(at));

describe('keptFromCommands on a Mac', () => {
  it('has a pattern for every name on the list, in the project and in a package made since', () => {
    const filled = (name: string) =>
      name.replace('?js', 'mjs').replace('?ts', 'cts').replace('?s', 'ts').replaceAll('*', 't');
    const names = [...BUILDS_WRITE, ...NAMES, ...SECRET_FILES].map(filled);
    const all = names.flatMap((name) => [name, `src/x/${name}`, `packages/new/${name}`, `libs/ui/new/${name}`]);
    expect(isClosed(all)).toEqual([]);
  });

  it('closes what would run in a package, there or not', () => {
    expect(
      isClosed([
        ...['packages/a/vite.config.js', 'packages/a/postcss.config.cjs', 'packages/a/.eslintrc.cjs'],
        ...['packages/a/node_modules/.bin/vite', 'packages/a/node_modules/vite/index.js'],
        ...['src/node_modules/react/index.js', 'packages/new/package.json', 'packages/a/.vscode/tasks.json'],
        ...['packages/a/.npmrc', 'site/vite.config.js', 'site/src/eslint.config.js', 'made/vite.config.js'],
      ]),
    ).toEqual([]);
  });

  it('closes a repository inside this one, and where git looks for hooks', () => {
    expect(isClosed(['src/lib/.git', 'vendor/x/.git/config', '.git/config', '.git/hooks/pre-commit'])).toEqual([]);
    expect(isClosed(['tools/hooks/pre-commit', '.githooks/pre-commit'])).toEqual([]);
    expect(isOpen(['.git/index', '.git/index.lock', '.git/HEAD', '.git/refs/heads/main.lock'])).toEqual([]);
  });

  it('closes every package and what Node loads compiled, and not where tools keep the rest', () => {
    const its = (at: string) => [`node_modules/${at}`, `packages/a/node_modules/${at}`];
    expect(
      isClosed(['.bun/r.js', '.prisma/c.js', '.store/x', '.deno/x', '.cache/jiti/a.cjs', 'vite/a.js'].flatMap(its)),
    ).toEqual([]);
    expect(
      isOpen(
        ['.vite/deps/package.json', '.vite-temp/vite.config.ts.timestamp-1.mjs', '.cache/x', '.vitest/x'].flatMap(its),
      ),
    ).toEqual([]);
  });

  it('closes the canvas’s own files but its drafts, and every folder of settings anywhere', () => {
    expect(isClosed(['.canvas/board.json', '.canvas/docs/a.md', '.canvas/drafts/a.test.ts'])).toEqual([]);
    expect(isOpen(['.canvas/drafts/a.html', '.canvas'])).toEqual([]);
    const folders = FOLDERS.filter((name) => name !== '.canvas');
    expect(isClosed([...folders, ...folders.map((name) => `packages/a/${name}/x`)])).toEqual([]);
  });

  it('leaves the project’s source, and what a build writes in its own folder', () => {
    expect(
      isOpen([
        ...[
          'src/a.ts',
          'src/app.css',
          'packages/a/src/x.ts',
          'README.md',
          'scripts/dev.mjs',
          'packages',
          'node_modules',
        ],
        ...['dist/package.json', 'dist/cjs/package.json', 'dist/app.config.js', 'packages/a/dist/cjs/package.json'],
        ...[
          'packages/a/dist/app.config.js',
          'site/dist/package.json',
          '.next/package.json',
          '.svelte-kit/tsconfig.json',
        ],
        ...['.next/standalone/node_modules/a/package.json', 'packages/a/.next/standalone/node_modules/a/b.js'],
      ]),
    ).toEqual([]);
  });

  // Claude Code also keeps a command from making the folders a rule starts with, up to its first pattern.
  it('names no folder that isn’t there as the start of a rule, but the ones it closes whole', () => {
    const starts = keptFromCommands(root, 'darwin')
      .map((rule) => path.relative(root, rule))
      .filter((rule) => /[*?[]/.test(rule))
      .map((rule) => rule.slice(0, rule.search(/[*?[]/)).split('/').slice(0, -1).join('/'))
      .filter((start) => start && !fs.existsSync(path.join(root, start)));
    expect([...new Set(starts)]).toEqual(['.canvas', '.canvas/drafts']);
  });

  it('is as many rules for a hundred packages as for twenty', () => {
    const before = keptFromCommands(root, 'darwin').length;
    for (let i = 0; i < 100; i++) write(`packages/p${i}/package.json`);
    expect(keptFromCommands(root, 'darwin').length).toBeLessThan(before + 20);
  });
});
