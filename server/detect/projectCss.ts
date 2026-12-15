import fs from 'node:fs/promises';
import path from 'node:path';

const CSS_DIRS = ['src', 'app', 'styles', 'assets', 'resources', 'css', '.'];
export const MAX_CSS_FILES = 300;
const MAX_CSS_BYTES = 512 * 1024;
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

/** The project's own stylesheets (not node_modules or build output), at most a few hundred. */
export async function projectCss(root: string, kind: RegExp = CSS_FILE): Promise<string[]> {
  const files: string[] = [];
  const seen = new Set<string>();
  for (const d of CSS_DIRS) await collectCss(path.join(root, d), d === '.' ? 1 : 5, files, seen, kind);
  return files;
}

async function isCssToRead(name: string, file: string, kind: RegExp): Promise<boolean> {
  if (!kind.test(name)) return false;
  const stat = await fs.stat(file).catch(() => null);
  return !!stat && stat.size <= MAX_CSS_BYTES;
}

async function collectCss(dir: string, depth: number, out: string[], seen: Set<string>, kind: RegExp): Promise<void> {
  if (depth < 0 || out.length >= MAX_CSS_FILES) return;
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) await collectCss(full, depth - 1, out, seen, kind);
    } else if (e.isFile() && !seen.has(full) && (await isCssToRead(e.name, full, kind))) {
      seen.add(full);
      out.push(full);
    }
    if (out.length >= MAX_CSS_FILES) return;
  }
}
