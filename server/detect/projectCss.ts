import fs from 'node:fs/promises';
import path from 'node:path';
import { byName } from './walkFiles.ts';

const CSS_DIRS = ['src', 'app', 'styles', 'assets', 'resources', 'css', '.'];
export const MAX_CSS_FILES = 300;
export const MAX_CSS_BYTES = 512 * 1024;
export const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'out',
  'coverage',
]);

const CSS_FILE = /\.(css|pcss|postcss)$/;
/** Sass source, in either syntax. */
export const SASS_FILE = /\.(scss|sass)$/;

/** The sizes of file taken: bigger than `over`, at most `upTo`. */
interface Sizes {
  over: number;
  upTo: number;
}
const ORDINARY: Sizes = { over: -1, upTo: MAX_CSS_BYTES };

/** The project's own stylesheets (not node_modules or build output), at most a few hundred. */
export async function projectCss(root: string, kind: RegExp = CSS_FILE, sizes: Sizes = ORDINARY): Promise<string[]> {
  const files: string[] = [];
  const seen = new Set<string>();
  for (const d of CSS_DIRS) await collectCss(path.join(root, d), d === '.' ? 1 : 5, { files, seen, kind, sizes });
  return files;
}

interface Search {
  files: string[];
  seen: Set<string>;
  kind: RegExp;
  sizes: Sizes;
}

async function isCssToRead(name: string, file: string, { kind, sizes }: Search): Promise<boolean> {
  if (!kind.test(name)) return false;
  const stat = await fs.stat(file).catch(() => null);
  return !!stat && stat.size > sizes.over && stat.size <= sizes.upTo;
}

async function collectCss(dir: string, depth: number, search: Search): Promise<void> {
  const { files, seen } = search;
  if (depth < 0 || files.length >= MAX_CSS_FILES) return;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  // What is read first can have what the rest don't: the same order wherever the project is.
  for (const e of entries.sort(byName)) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) await collectCss(full, depth - 1, search);
    } else if (e.isFile() && !seen.has(full) && (await isCssToRead(e.name, full, search))) {
      seen.add(full);
      files.push(full);
    }
    if (files.length >= MAX_CSS_FILES) return;
  }
}
