// What Claude Code's sandbox keeps a command from writing on a Mac, for its `denyWrite`: patterns, so that a config or a
// package made while a run goes is covered as one that was there is. Each adds to what every command takes to start, so
// a name is closed everywhere at once where nothing but a person writes it, and only the few names a build writes too
// (`IN_BUILDS`) are closed folder by folder. Claude Code leaves patterns out on Linux (keptPaths.ts).

import fs from 'node:fs';
import path from 'node:path';
import { isBuildFolder } from '../../src/shared/looksGenerated.ts';
import { entriesOf, gitHooks, textOf } from './projectFolders.ts';
import { COMPILED, FOLDERS, GIT, isPattern, NAMES } from './runsOutside.ts';

/** Any folder but a hidden one: what tools keep and builds write is mostly in those. */
const SHOWN = '[a-zA-Z0-9@_]*';

/** A folder at the top that no build is named like: not one that starts as `build`, `dist`, `out`, `_site` or `coverage`. */
const NO_BUILD = [
  '[0-9@ae-np-z]*',
  ...[
    ['b', 'a-tv-z'],
    ['c', 'a-np-z'],
    ['d', 'a-hj-z'],
    ['o', 'a-tv-z'],
  ].map(([first, next]) => `${first}[0-9${next}]*`),
];
const STARTS_AS_BUILD = /^(?:bu|co|di|ou|_)/i;

/** The folders at the top and the packages in them looked at, for a bound on how many patterns there are. */
const MAX_TOP = 20;
const MAX_PARENTS = 6;
const MAX_NAMED = 100;
const MAX_PACKAGES = 20;

/**
 * A folder that isn't there yet, as a pattern: Claude Code also keeps a command from making the folders a path starts
 * with, as far as its first pattern, and a tool may need this one.
 */
const absent = (folder: string) => `[${folder[0]}]${folder.slice(1)}`;

/** Folders that hold packages by what the project's own files say: `packages/*`, `libs/ui/*`. */
function workspaceParents(root: string): string[] {
  const text = `${textOf(path.join(root, 'package.json'))}\n${textOf(path.join(root, 'pnpm-workspace.yaml'))}`;
  // Word by word, each matched from its start, so no pattern goes back over the text.
  const words = text.split(/["'\s,]/);
  return words.flatMap((word) => /^([\w@-]+(?:\/[\w@-]+)*)\/\*{1,2}$/.exec(word)?.[1] ?? []);
}

const hasPackage = (folder: string) => fs.existsSync(path.join(folder, 'package.json'));

/** The packages directly in a folder, by name. */
const packagesIn = (folder: string): string[] =>
  entriesOf(folder)
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !isPattern(e.name))
    .map((e) => e.name)
    .filter((name) => hasPackage(path.join(folder, name)));

const isOwn = (name: string) =>
  !name.startsWith('.') && name !== 'node_modules' && !isBuildFolder(name) && !isPattern(name);

/** What each of the project's folders at the top is: one that holds packages, one that is a package, or its source. */
function topFolders(root: string) {
  const top = entriesOf(root)
    .filter((e) => e.isDirectory() && isOwn(e.name))
    .map((e) => e.name)
    .slice(0, MAX_TOP);
  // A script may name any folder (`eslint src/*`): one that is there and holds no package is no parent.
  const isParent = (name: string) =>
    !fs.existsSync(path.join(root, name)) || packagesIn(path.join(root, name)).length > 0;
  const named = [...new Set(workspaceParents(root))].slice(0, MAX_NAMED).filter(isParent);
  const parents = new Set(named.slice(0, MAX_PARENTS));
  const packages: string[] = [];
  const source: string[] = [];
  for (const name of top) {
    const inside = packagesIn(path.join(root, name));
    if (hasPackage(path.join(root, name))) packages.push(name);
    else if (inside.length) parents.add(name);
    else if (!parents.has(name)) source.push(name);
    packages.push(...inside.map((p) => `${name}/${p}`));
  }
  const all = [...new Set([...parents, 'packages', 'apps'])];
  return { parents: all.map((p) => (fs.existsSync(path.join(root, p)) ? p : absent(p))), packages, source };
}

/** `BUILDS_WRITE` in runsOutside.ts, in as few patterns as Claude Code's own allow. */
const IN_BUILDS = ['package.json', 'tsconfig*.json', '*.config.[jt]s*', '*.config.[cm][jt]s'];

type Top = ReturnType<typeof topFolders>;

/** Where a name a build writes too is closed: not in a build's own folder, at the top or in a package. */
const beforeNames = ({ parents, packages, source }: Top): string[] => [
  '',
  ...NO_BUILD.map((name) => `${name}/`),
  ...source.map((name) => `${name}/**/`),
  ...packages
    .filter((p) => !p.includes('/'))
    .flatMap((p) => [...(STARTS_AS_BUILD.test(p) ? [`${p}/`] : []), `${p}/${absent('src')}/**/`]),
  ...parents.flatMap((p) => [`${p}/?*/`, `${p}/${SHOWN}/src/**/`]),
];

/** `node_modules` at the top and down to three folders in, never in a hidden one, where a build puts packages of its own. */
const PACKAGE_FOLDERS = [0, 1, 2, 3].map((depth) => `${`${SHOWN}/`.repeat(depth)}${absent('node_modules')}`);
/**
 * Every package, and every hidden folder beside them (`.bin`, `.pnpm`, `.prisma`) but where tools keep what they work
 * out, which a test run can't do without: `.cache`, `.vite`, `.vite-temp`, `.vitest`, `.tmp`, `.astro`.
 */
const IN_PACKAGES = [SHOWN, '.[bd-suw-z]*'];

const CODE = ['?s', '?js', '?ts', '?sx', 'json'];
/** Drafts are pages, which a command may write as a tool may. Nothing else in the canvas's folder is a run's to write. */
const IN_CANVAS = ['*.*', 'docs', 'snapshots', ...CODE.map((ext) => `drafts/*.${ext}`)].map((p) => `.canvas/${p}`);

/** Whole paths too, which also can't be reached by moving the folder they're in. */
const whole = (root: string, { packages }: Top): string[] => [
  'package.json',
  ...['node_modules/.bin'].filter((at) => fs.existsSync(path.join(root, at))),
  ...FOLDERS.filter((name) => name !== '.canvas'),
  ...gitHooks(root),
  ...(fs.lstatSync(path.join(root, '.git'), { throwIfNoEntry: false })?.isFile()
    ? ['.git']
    : GIT.map((name) => `.git/${name}`)),
  ...packages
    .slice(0, MAX_PACKAGES)
    .flatMap((p) => [
      `${p}/package.json`,
      ...[`${p}/node_modules/.bin`].filter((at) => fs.existsSync(path.join(root, at))),
    ]),
];

/** The rules, each from the root. */
export function keptPatterns(root: string): string[] {
  const top = topFolders(root);
  return [
    ...whole(root, top),
    ...beforeNames(top).flatMap((before) => IN_BUILDS.map((name) => before + name)),
    ...[...NAMES, ...FOLDERS.filter((name) => name !== '.canvas')].map((name) => `**/${name}`),
    // A repository inside this one, or a submodule's pointer to one: its config names commands git runs.
    // In any folder at all, a hidden one too, but not the project's own at the top.
    '?*/**/.git',
    ...PACKAGE_FOLDERS.flatMap((folder) => IN_PACKAGES.map((name) => `${folder}/${name}`)),
    ...PACKAGE_FOLDERS.slice(0, 3).flatMap((folder) => COMPILED.map((name) => `${folder}/${name}`)),
    ...IN_CANVAS,
  ];
}
