import fs from 'node:fs/promises';
import path from 'node:path';
import type { Generated } from '../../src/shared/context.ts';
import { BUILD_NAMES, BY_NAME, buildFolderOf, isBuildFolder } from '../../src/shared/looksGenerated.ts';
import { readOwnFile } from '../ownFile.ts';
import { noteUnread } from '../readBudget.ts';
import { gitIgnores } from './gitignore.ts';
import { byName } from './walkFiles.ts';

// Which of a project's files and folders look made by a build, so that Claude changes their source instead: the next
// build overwrites what is changed in them. Read from names, the root `.gitignore` as text, and what sits beside what.
// Nothing is run, and it is only ever said as "looks generated".

export { BY_NAME, buildFolderOf, whyGenerated } from '../../src/shared/looksGenerated.ts';

/** Never looked into, and never worth saying: nobody is told not to edit these, or looks there. */
const NEVER = new Set(['node_modules', '.git', '.canvas', 'coverage', 'vendor', 'bower_components']);

const MAX_FOLDERS_LOOKED = 500;
const MAX_DEPTH = 3;
const MAX_SAID = 20;
const MAX_ENTRIES = 200;

export const BY_GIT = 'git ignores it';

/** What makes a stylesheet or script that has one of these beside it, under the same name. */
const SOURCES: Record<string, string[]> = {
  '.css': ['.scss', '.sass', '.less', '.styl'],
  '.js': ['.ts', '.tsx', '.coffee'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

/** The files that, beside this one, are what it is made from. */
function sourcesOf(file: string): string[] {
  const ext = path.posix.extname(file);
  const stem = file.slice(0, -ext.length);
  const names = (SOURCES[ext] ?? []).map((e) => stem + e);
  if (stem.endsWith('.min')) names.push(stem.slice(0, -'.min'.length) + ext);
  return names;
}

/** The file beside this one that it looks made from. */
async function sourceBeside(root: string, file: string): Promise<string | null> {
  for (const name of sourcesOf(file)) {
    const found = await fs.stat(path.join(root, name)).catch(() => null);
    if (found?.isFile()) return name;
  }
  return null;
}

const entries = (dir: string) =>
  fs
    .readdir(dir, { withFileTypes: true })
    .then((list) => list.sort(byName))
    .catch(() => []);

/** Whether a folder holds anything a page is made of: an ignored folder of logs or pictures is nobody's to warn of. */
async function holdsPages(dir: string, depth = 4): Promise<boolean> {
  const list = (await entries(dir)).slice(0, MAX_ENTRIES);
  if (list.some((e) => e.isFile() && /\.(css|[mc]?js|html)$/.test(e.name))) return true;
  if (depth === 0) return false;
  for (const e of list) if (e.isDirectory() && (await holdsPages(path.join(dir, e.name), depth - 1))) return true;
  return false;
}

interface Look {
  folder: string;
  depth: number;
}

function whyFolder(folder: string, ignored: (folder: string) => boolean): string | null {
  if (isBuildFolder(folder)) return BY_NAME;
  const hidden = path.posix.basename(folder).startsWith('.');
  return !hidden && ignored(folder) ? BY_GIT : null;
}

/** Look at one folder's folders: those that look generated are added to `found`, the rest returned to be looked in. */
async function lookIn(
  root: string,
  { folder, depth }: Look,
  ignored: (folder: string) => boolean,
  found: Record<string, string>,
): Promise<Look[]> {
  const inner: Look[] = [];
  for (const e of await entries(path.join(root, folder))) {
    if (!e.isDirectory() || NEVER.has(e.name)) continue;
    const child = folder ? `${folder}/${e.name}` : e.name;
    const why = whyFolder(child, ignored);
    if (why === null) {
      if (depth < MAX_DEPTH && !e.name.startsWith('.')) inner.push({ folder: child, depth: depth + 1 });
    } else if (Object.keys(found).length < MAX_SAID && (await holdsPages(path.join(root, child)))) {
      found[child] = why;
    }
  }
  return inner;
}

/** The project's folders that look generated, each with why; one inside another of them isn't said again. */
async function generatedFolders(root: string, ignored: (folder: string) => boolean): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const waiting: Look[] = [{ folder: '', depth: 0 }];
  for (let i = 0; i < waiting.length && i < MAX_FOLDERS_LOOKED; i++) {
    waiting.push(...(await lookIn(root, waiting[i], ignored, found)));
  }
  return found;
}

/** The project's `.gitignore`, as a question about a path; `ranOut` is told once it takes too long to match. */
const ignoresOf = async (root: string, ranOut: () => void) =>
  gitIgnores((await readOwnFile(root, path.join(root, '.gitignore')).catch(() => null)) ?? '', ranOut);

/** The name of the project's own folder, when it is a build's: everything in it may be output. */
export const builtProjectFolder = (root: string): string | null => {
  const own = path.basename(root);
  return BUILD_NAMES.has(own) ? own : null;
};

/** Whether what a walk of a project comes to looks generated, by the same signs as `findGenerated`. */
export interface GeneratedCheck {
  folder: (rel: string) => boolean;
  /** `beside`: the names in the file's folder. */
  file: (rel: string, beside: Set<string>) => boolean;
  /** Whether every answer so far was given with the whole of the `.gitignore`. */
  isWhole: () => boolean;
}

export async function generatedCheck(root: string): Promise<GeneratedCheck> {
  let whole = true;
  const ignores = await ignoresOf(root, () => {
    whole = false;
  });
  return {
    folder: (rel) => whyFolder(rel, (folder) => ignores(folder, true)) !== null,
    file: (rel, beside) => ignores(rel) || sourcesOf(path.posix.basename(rel)).some((name) => beside.has(name)),
    isWhole: () => whole,
  };
}

/** What looks generated: the project's folders, and of the files the context names, the ones it isn't safe to change. */
export async function findGenerated(root: string, named: string[]): Promise<Generated> {
  const ignores = await ignoresOf(root, () => noteUnread('.gitignore'));
  const folders = await generatedFolders(root, (folder) => ignores(folder, true));
  const files: Record<string, string> = {};
  for (const file of new Set(named)) {
    const folder = buildFolderOf(file);
    const source = folder ? null : await sourceBeside(root, file);
    if (folder) files[file] = `in ${folder}, ${BY_NAME}`;
    else if (ignores(file)) files[file] = BY_GIT;
    else if (source) files[file] = `looks made from ${source}, beside it`;
  }
  const own = builtProjectFolder(root);
  return { folders, files, ...(own && { projectFolder: own }) };
}

const listed = (record: Record<string, string>) =>
  Object.entries(record)
    .map(([name, why]) => `${name} (${why})`)
    .join(', ');

/** The same, as notes about the project for Claude to read. */
export function generatedNotes({ folders, files, projectFolder }: Generated): string[] {
  const notes: string[] = [];
  if (projectFolder) {
    notes.push(
      `The project folder is named ${projectFolder}, so it may itself be a build's output: find the source before changing files here.`,
    );
  }
  if (Object.keys(folders).length) {
    notes.push(
      `These folders look generated, so a build overwrites what is changed in them: ${listed(folders)}. Change the source a file there is made from, not the file.`,
    );
  }
  if (Object.keys(files).length) {
    notes.push(`These files named here look generated: ${listed(files)}. Change their source instead.`);
  }
  return notes;
}
