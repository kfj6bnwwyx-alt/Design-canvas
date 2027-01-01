// What a sandbox that takes only whole paths keeps a command from writing: Codex's (`read`), and Claude Code's on Linux,
// where it leaves patterns out. So it's what is there as a run starts, and on a Mac the usual names that aren't yet. What
// can't be closed this way is in docs/gaps.md.

import fs from 'node:fs';
import path from 'node:path';
import { isBuildFolder } from '../../src/shared/looksGenerated.ts';
import { matchesName } from './denyPatterns.ts';
import { entriesOf, gitHooks, textOf } from './projectFolders.ts';
import { COMPILED, FOLDERS, GIT, isPattern, NAMES, runsOutside, SCRIPTS, TELLS_AGENTS } from './runsOutside.ts';

/** Enough for any project someone works on, and a bound on what looking costs. */
const MAX_FOLDERS = 3000;
/** Looked at in one go before anything else on the server gets its turn, when there is time. */
const AT_ONCE = 50;
/** What one argument may hold on Linux is 128 KB, and this isn't all that's in it. */
const MAX_BYTES = 60_000;

/** What one folder holds that matters, by name. */
interface Folder {
  mtime: number;
  folders: string[];
  files: string[];
  hasPackages: boolean;
  hasGit: boolean;
}

export interface Found {
  /** Files that run, below the top folder and in it. */
  files: string[];
  /** Each `node_modules` beside the project's own folders. */
  packages: string[];
  /** The `.git` of each repository or submodule inside this one. */
  gits: string[];
}

/** Each folder as last read, by its whole path: read again only when something in it was made or taken away. */
const read = new Map<string, Folder>();

function readFolder(root: string, at: string): Folder {
  const dir = path.join(root, at);
  const mtime = fs.statSync(dir, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const last = read.get(dir);
  if (last?.mtime === mtime) return last;
  // Read as a pattern by either sandbox, such a name would be something else.
  const entries = entriesOf(dir).filter((e) => !isPattern(e.name));
  const isOwn = (e: fs.Dirent) =>
    e.isDirectory() &&
    !e.name.startsWith('.') &&
    e.name !== 'node_modules' &&
    !isBuildFolder(path.posix.join(at, e.name));
  const folder = {
    mtime,
    folders: entries.filter(isOwn).map((e) => e.name),
    files: entries.filter((e) => !e.isDirectory() && runsOutside(e.name)).map((e) => e.name),
    hasPackages: entries.some((e) => e.name === 'node_modules'),
    hasGit: entries.some((e) => e.name === '.git'),
  };
  read.set(dir, folder);
  return folder;
}

/** What's in the project now, nearest first, by its path from the root. Not in packages, builds or hidden folders. */
function* look(root: string): Generator<void, Found> {
  const found: Found = { files: [], packages: [], gits: [] };
  const folders = [''];
  for (let i = 0; i < folders.length && i < MAX_FOLDERS; i++) {
    const at = folders[i];
    const { folders: inside, files, hasPackages, hasGit } = readFolder(root, at);
    folders.push(...inside.map((name) => path.posix.join(at, name)));
    found.files.push(...files.map((name) => path.posix.join(at, name)));
    if (hasPackages) found.packages.push(path.posix.join(at, 'node_modules'));
    if (hasGit && at) found.gits.push(path.posix.join(at, '.git'));
    if (i % AT_ONCE === AT_ONCE - 1) yield;
  }
  return found;
}

const IS_CONFIG = /\.conf(?:ig)?\.|rc(?:\.|$)/;

function riskOf(file: string): number {
  const name = path.basename(file).toLowerCase();
  if (name === 'package.json') return 0;
  if (IS_CONFIG.test(name) || TELLS_AGENTS.includes(name)) return 1;
  return SCRIPTS.some((glob) => matchesName(glob, name)) ? 3 : 2;
}

/** What more would run by itself goes first: packages, then configs, and shell scripts last. */
const byRisk = (files: string[]) => files.toSorted((a, b) => riskOf(a) - riskOf(b));

/** What was there when the canvas first looked, by root: what a run made since never goes ahead of it. */
const first = new Map<string, Set<string>>();

/** What was there at first, and within that the riskiest. */
function oldFirst(root: string, found: Found): Found {
  const known = first.get(root) ?? new Set([...found.files, ...found.packages, ...found.gits]);
  first.set(root, known);
  const sorted = (paths: string[]) => paths.toSorted((a, b) => Number(known.has(b)) - Number(known.has(a)));
  return { files: sorted(byRisk(found.files)), packages: sorted(found.packages), gits: sorted(found.gits) };
}

export function lookThrough(root: string): Found {
  const looking = look(root);
  for (;;) {
    const step = looking.next();
    if (step.done) return oldFirst(root, step.value);
  }
}

/** The same with everything else on the server getting its turn, so that looking again as a run starts is quick. */
export async function lookAhead(root: string): Promise<Found> {
  const looking = look(root);
  for (;;) {
    const step = looking.next();
    if (step.done) return oldFirst(root, step.value);
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const isThere = (root: string, at: string) => !!fs.lstatSync(path.join(root, at), { throwIfNoEntry: false });

/** On Linux a sandbox may put an empty file where a path it's given is missing, which a tool would take for a config. */
const canNameMissing = (platform: NodeJS.Platform) => platform === 'darwin';

/** Tools whose config a project may not have yet, so that a command can't bring it one, and what each calls it. */
const TOOLS = ['vite', 'vitest', 'next', 'nuxt', 'astro', 'svelte', 'postcss', 'tailwind', 'webpack', 'rollup', 'babel']
  .concat('jest', 'playwright', 'eslint', 'prettier')
  .map((name) => ({ name, config: `${name}.config` }))
  .concat({ name: 'gulp', config: 'gulpfile' }, { name: 'grunt', config: 'gruntfile' });

/** What a git hook of a tool's reads its commands from, which a project with that hook in place may not have yet. */
const HOOK_TOOLS = [
  { name: 'lefthook', configs: ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml'] },
  { name: 'pre-commit', configs: ['.pre-commit-config.yaml'] },
  { name: 'simple-git-hooks', configs: ['.simple-git-hooks.js', '.simple-git-hooks.json'] },
  { name: 'lint-staged', configs: ['.lintstagedrc', '.lintstagedrc.json', 'lint-staged.config.js'] },
];

function hookConfigs(root: string): string[] {
  const has = ['package.json', '.git/hooks/pre-commit'].map((at) => textOf(path.join(root, at))).join('\n');
  return HOOK_TOOLS.filter(({ name }) => has.includes(name)).flatMap(({ configs }) => configs);
}

/** The configs of the tools this project has, by the names each goes by, the usual ones of every tool first. */
function toolConfigs(root: string): string[] {
  const has = textOf(path.join(root, 'package.json'));
  const its = TOOLS.filter(({ name }) => has.includes(name));
  return ['js', 'ts', 'mjs', 'cjs', 'mts', 'cts'].flatMap((ext) => its.map(({ config }) => `${config}.${ext}`));
}

/** The canvas's own files; its drafts are a run's to write. */
const inCanvas = (root: string): string[] =>
  entriesOf(path.join(root, '.canvas'))
    .map((entry) => entry.name)
    .filter((name) => name !== 'drafts' && !isPattern(name))
    .map((name) => `.canvas/${name}`);

const inGit = (root: string): string[] =>
  fs.lstatSync(path.join(root, '.git'), { throwIfNoEntry: false })?.isDirectory()
    ? GIT.map((name) => `.git/${name}`)
    : ['.git'];

/** For Claude Code where it takes no patterns: only what's there, the nearest first, as far as one argument holds. */
export function keptThere(root: string): string[] {
  const { files, packages, gits } = lookThrough(root);
  const inPackages = packages.flatMap((folder) => ['.bin', '.pnpm', ...COMPILED].map((name) => `${folder}/${name}`));
  const folders = [
    ...FOLDERS.filter((name) => name !== '.canvas'),
    ...inCanvas(root),
    ...inGit(root),
    ...gitHooks(root),
  ];
  const all = [...folders, ...gits, ...files, ...inPackages].filter((at) => isThere(root, at));
  let bytes = 0;
  return all.filter((at) => {
    bytes += root.length + at.length + 4;
    return bytes < MAX_BYTES;
  });
}

/** Folders of packages closed, each of which takes several rules. */
const MAX_PACKAGES = 3;
const MAX_GITS = 5;
/**
 * What each rule costs grows with how many there are: measured on a Mac, 50 add a third of a second to every command
 * and 100 two seconds. The names that matter in any project have places of their own, so that no number of files a
 * command makes takes one from them.
 */
const MAX_FIXED = 38;
const MAX_FOUND = 12;

export interface Kept {
  /** Folders and files a command can only read. */
  closed: string[];
  /** Each folder of packages closed, whose caches stay open. */
  packages: string[];
  /** How many files that run are there and stayed open for want of places. */
  open: number;
}

/** For Codex. `isShut` is what its sandbox closes by itself, or by a rule of another kind. */
export function keptByPath(root: string, isShut: (at: string) => boolean, platform = process.platform): Kept {
  const { files, packages, gits } = lookThrough(root);
  const usable = (at: string) => !isShut(at) && (canNameMissing(platform) || isThere(root, at));
  const theirs = packages.slice(0, MAX_PACKAGES);
  const usual = NAMES.filter((name) => !isPattern(name) && !TELLS_AGENTS.includes(name));
  const fixed = [
    ...theirs.flatMap((folder) => [folder, `${folder}/${COMPILED[0]}`]),
    ...FOLDERS.filter((name, i) => i < 9 || isThere(root, name)),
    ...gitHooks(root),
    ...gits.slice(0, MAX_GITS),
    ...['package.json', '.mcp.json', 'claude.md', 'agents.md'],
    ...hookConfigs(root),
    ...toolConfigs(root),
    ...TELLS_AGENTS,
    ...usual,
    ...FOLDERS,
  ];
  const named = [...new Set(fixed.filter(usable))].slice(0, MAX_FIXED);
  const others = files.filter((file) => !isShut(file) && !named.some((at) => at.toLowerCase() === file.toLowerCase()));
  return {
    closed: [...named, ...others.slice(0, MAX_FOUND)],
    packages: theirs,
    open: Math.max(0, others.length - MAX_FOUND),
  };
}
