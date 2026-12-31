// What in a project runs, or is obeyed, outside the sandbox a run's commands are kept in: an install, a build, a hook, a
// tool's config, an agent's own settings. One list for all three that go by it: which file a yes for the run never
// covers (runGrants.ts), what a sandboxed command can't write (command.ts, codex/flags.ts), and which commands always
// ask. The project's own source isn't in it, though a dev server runs that too: changing it is what a run is for, so the
// card says so instead (cardNotes.ts).

import fs from 'node:fs';
import path from 'node:path';
import { isBuildFolder } from '../../src/shared/looksGenerated.ts';
import { matchesName, wordsOf } from './denyPatterns.ts';

const CODE = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'];

/** Files by name, in any folder. `*` is any run of characters, and case doesn't count. */
const NAMES = [
  ...['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'],
  ...['*.lock', '*.lockb', 'bunfig.toml', '.pnpmfile.cjs', '.pnp.cjs', '.pnp.loader.mjs'],
  ...['dockerfile', 'makefile', 'justfile', 'procfile', 'turbo.json', 'deno.json', 'deno.jsonc', 'tsconfig*.json'],
  ...['sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'command'].map((ext) => `*.${ext}`),
  ...CODE.flatMap((ext) => [`*.config.${ext}`, `gulpfile.${ext}`, `gruntfile.${ext}`]),
  // `.npmrc`, `.envrc`, `.eslintrc.cjs`, `.yarnrc.yml` and their like.
  ...['.*rc', '.*rc.*', '.gitmodules', '.pre-commit-config.yaml', 'lefthook.yml', '.lefthook.yml'],
  // What an agent is told, or is given to run.
  ...['.mcp.json', 'claude.md', 'claude.local.md', 'agents.md'],
];

/** Tools whose config a project may not have yet, so that a command can't bring it one, and what each calls it. */
const TOOLS = [
  ...['vite', 'vitest', 'next', 'nuxt', 'astro', 'svelte', 'postcss', 'tailwind', 'webpack', 'rollup', 'babel'],
  ...['jest', 'playwright', 'eslint', 'prettier'],
].map((name) => ({ name, config: `${name}.config` }));
TOOLS.push({ name: 'gulp', config: 'gulpfile' }, { name: 'grunt', config: 'gruntfile' });

const isPattern = (name: string) => /[*?[\]]/.test(name);

/** Files at the top of a project that would be used if they were made, what matters most first. */
const COULD_BE = [
  ...['.mcp.json', 'claude.md', 'claude.local.md', 'agents.md', '.npmrc', '.envrc', '.yarnrc', '.yarnrc.yml'],
  ...NAMES.filter((name) => !isPattern(name) && !/^(?:gulp|grunt)file/.test(name)),
];

/** Folders of the project's own whose files are run or obeyed. */
const FOLDERS = [
  ...['.canvas', '.claude', '.codex', '.devin', '.agents', '.cursor'],
  ...['.husky', '.github', '.circleci', '.vscode', '.idea', '.devcontainer', '.storybook', '.yarn'],
];

/** What in `.git` names a command to run, or says where to look for one. The rest is left, so a commit still works. */
const GIT = ['hooks', 'config', 'config.worktree', 'commondir', 'info', 'modules', 'worktrees'];

/** Whether a file of this name is run, or tells something what to run, outside the sandbox. */
export const runsOutside = (name: string): boolean => NAMES.some((glob) => matchesName(glob, name));

const CLOSED = new Set([...FOLDERS, '.git', 'node_modules']);

const isDraftPage = (word: string) => /(?:^|\/)\.canvas\/drafts\/[^/]+\.html$/.test(word);

function isNamed(word: string): boolean {
  if (isDraftPage(word)) return false;
  const parts = word.toLowerCase().split('/').filter(Boolean);
  return parts.some((p) => CLOSED.has(p)) || runsOutside(parts.at(-1) ?? '');
}

const INSTALLS = /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|ci|add|remove|rm|uninstall|update|up|upgrade|link|rebuild)\b/;

/** How a command changes the packages, or null: that names no file, and writes code that everything runs. */
export const installs = (command: string): string | null => INSTALLS.exec(command)?.[0] ?? null;

/**
 * What a command's text names that runs outside the sandbox, or null. A look at its words and no
 * reading of the shell: a name put together as it runs, matched by a pattern or written in a script it calls isn't seen,
 * and there only the sandbox refuses the write. A name that's only read counts too.
 */
export const namesWhatRuns = (command: string): string | null => wordsOf(command).find(isNamed) ?? null;

/** Enough for any project someone works on, and a bound on what looking costs as each run starts. */
const MAX_FOLDERS = 3000;
const MAX_FILES = 500;
const MAX_PACKAGES = 100;

interface Found {
  /** Files that run, below the top folder and in it. */
  files: string[];
  /** Each `node_modules` beside the project's own folders. */
  packages: string[];
}

const entriesOf = (dir: string) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};

/** Notes what one thing in a folder is, and gives back a folder of the project's own to look in. */
function sort(entry: fs.Dirent, at: string, found: Found): string[] {
  // Read as a pattern by either sandbox, it would name something else.
  if (isPattern(entry.name)) return [];
  if (entry.name === 'node_modules') found.packages.push(at);
  else if (entry.isDirectory()) return entry.name.startsWith('.') || isBuildFolder(at) ? [] : [at];
  else if (runsOutside(entry.name)) found.files.push(at);
  return [];
}

/** What's in the project now, nearest first, by its path from the root. Not in packages, builds or hidden folders. */
function lookThrough(root: string): Found {
  const found: Found = { files: [], packages: [] };
  const folders = [''];
  for (let i = 0; i < folders.length && i < MAX_FOLDERS; i++) {
    for (const entry of entriesOf(path.join(root, folders[i])))
      folders.push(...sort(entry, path.posix.join(folders[i], entry.name), found));
  }
  return { files: found.files.slice(0, MAX_FILES), packages: found.packages.slice(0, MAX_PACKAGES) };
}

const isThere = (file: string) => fs.lstatSync(file, { throwIfNoEntry: false });

function inGit(root: string): string[] {
  const git = isThere(path.join(root, '.git'));
  if (!git) return [];
  return git.isDirectory() ? GIT.map((name) => `.git/${name}`) : ['.git'];
}

/** On Linux a sandbox may put an empty file where a path it's given is missing, which a tool would take for a config. */
const canNameMissing = (platform: NodeJS.Platform) => platform === 'darwin';

const usable = (root: string, paths: string[], platform: NodeJS.Platform) =>
  canNameMissing(platform) ? paths : paths.filter((p) => isThere(path.join(root, p)));

/** The commands packages put in reach of everything, and pnpm's store of the packages themselves. */
const inPackages = (folder: string) => [`${folder}/.bin`, `${folder}/.pnpm`];
/** Every package itself, but not what tools keep beside them (`.vite`, `.cache`). */
const eachPackage = (folder: string) => `${folder}/[a-zA-Z0-9@_]*`;

const CANVAS = '.canvas';
/** Drafts are pages, which a command may write as a tool may. Nothing else in the canvas's folder is a run's to write. */
const DRAFTS = 'drafts';
/** Its files all have an ending, and its folder of drafts has none. A test in that folder is one a watcher would run. */
const CANVAS_PATTERNS = [
  `${CANVAS}/*.*`,
  ...[...CODE, 'jsx', 'tsx', 'json'].map((ext) => `${CANVAS}/${DRAFTS}/*.${ext}`),
];

function inCanvas(root: string): string[] {
  const there = entriesOf(path.join(root, CANVAS)).map((entry) => entry.name);
  return [...new Set([...there, 'docs', 'snapshots'])]
    .filter((n) => n !== DRAFTS && !isPattern(n))
    .map((n) => `${CANVAS}/${n}`);
}

const textOf = (file: string) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** The configs of the tools this project has, by any name each goes by. */
function toolConfigs(root: string): string[] {
  const has = textOf(path.join(root, 'package.json'));
  return TOOLS.filter(({ name }) => has.includes(name)).flatMap(({ config }) => CODE.map((ext) => `${config}.${ext}`));
}

/** The files as whole paths from the root, with no patterns: what's there now, then on a Mac what could be made. */
export function keptFiles(root: string, platform: NodeJS.Platform = process.platform): string[] {
  return [...new Set([...lookThrough(root).files, ...usable(root, [...toolConfigs(root), ...COULD_BE], platform)])];
}

/** The folders, or what in one: all of it, but in the canvas's own, git's and `node_modules`. */
function keptInFolders(root: string, platform: NodeJS.Platform): string[] {
  const whole = FOLDERS.filter((folder) => folder !== CANVAS);
  const packages = lookThrough(root).packages.flatMap(inPackages);
  return usable(root, [...whole, ...inCanvas(root), ...inGit(root), ...packages], platform);
}

/**
 * What Claude Code's sandbox keeps a command from writing, for its `denyWrite`. A path given whole also can't be reached
 * by moving a folder it's in. Patterns, which it leaves out on Linux, are for the top folder alone, since builds write a
 * `package.json` of their own further in (`.next`).
 */
export function keptFromCommands(root: string, platform: NodeJS.Platform = process.platform): string[] {
  const packages = lookThrough(root).packages.map(eachPackage);
  const patterns = [...NAMES.filter(isPattern), ...CANVAS_PATTERNS, ...packages];
  const whole = [...keptInFolders(root, platform), ...keptFiles(root, platform)];
  return [...whole, ...(canNameMissing(platform) ? patterns : [])].map((p) => `${root}/${p}`);
}

/** The folders alone, from the root, for a sandbox that closes a folder but for places in it (codex/flags.ts). */
export function keptFolders(root: string, platform: NodeJS.Platform = process.platform) {
  return { closed: usable(root, FOLDERS, platform), packages: lookThrough(root).packages };
}
