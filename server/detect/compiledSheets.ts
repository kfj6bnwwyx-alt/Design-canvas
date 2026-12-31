import fs from 'node:fs/promises';
import path from 'node:path';
import { isRealFolder, readOwnFile } from '../ownFile.ts';
import { walk } from './walkFiles.ts';

// Finding the stylesheets a project's build has written, to read as text what its Sass is made of. Only inside the
// project (a link is never followed), in the folders a build or a hand-run Sass writes to, and within a budget of
// folder entries, files, bytes and time.

/** Where compiled CSS is put, a project's own folders last; '' is the project's root, looked at on its own. */
const FOLDERS = [
  'dist',
  'build',
  'out',
  '_site',
  '.next/static',
  '.nuxt/dist',
  '.svelte-kit/output',
  'public',
  'static',
  'www',
  'wwwroot',
  'assets',
  'css',
  'styles',
  'src',
  'app',
  '',
];
const LIMITS = { entries: 2000, files: 24, bytes: 2 * 1024 * 1024, total: 12 * 1024 * 1024, millis: 15_000 };
/** A checkout writes a project's files in any order within a moment: a sheet this little older than the Sass isn't stale. */
const SAME_MOMENT_MS = 10_000;

export interface CompiledSheet {
  /** Its path in the project. */
  name: string;
  css: string;
}

const isCss = (parts: string[]) => /\.css$/i.test(parts.at(-1) ?? '');

/** The names of the `.css` files of one folder and, unless it is the root, of those under it. */
async function cssIn(root: string, folder: string): Promise<string[]> {
  const base = path.join(root, folder);
  if (!(await isRealFolder(root, base).catch(() => false))) return [];
  if (folder) return (await walk(base, { left: LIMITS.entries })).filter(isCss).map((p) => path.join(folder, ...p));
  const entries = await fs.readdir(base, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isFile() && isCss([e.name])).map((e) => e.name);
}

/** The `.css` files worth reading: not too big, and not older than the Sass (a build from before it says what it was). */
async function fresh(root: string, names: string[], since: number): Promise<{ name: string; size: number }[]> {
  const found = await Promise.all(
    names.map(async (name) => {
      const stat = await fs.lstat(path.join(root, name)).catch(() => null);
      if (!stat?.isFile() || stat.size > LIMITS.bytes || stat.mtimeMs < since - SAME_MOMENT_MS) return [];
      return [{ name, size: stat.size, at: stat.mtimeMs }];
    }),
  );
  return found.flat().sort((a, b) => b.at - a.at || a.name.localeCompare(b.name));
}

/** When the newest of these files was last written; 0 when there are none. */
export async function newest(files: string[]): Promise<number> {
  const stats = await Promise.all(files.map((f) => fs.stat(f).catch(() => null)));
  return stats.reduce((latest, stat) => Math.max(latest, stat?.mtimeMs ?? 0), 0);
}

/** The project's compiled stylesheets written since `since`, the newest first. */
export async function* compiledSheets(root: string, since: number): AsyncGenerator<CompiledSheet> {
  const until = Date.now() + LIMITS.millis;
  const names = new Set<string>();
  for (const folder of FOLDERS) {
    if (Date.now() > until) break;
    for (const name of await cssIn(root, folder)) names.add(name);
  }
  let total = 0;
  for (const { name, size } of (await fresh(root, [...names], since)).slice(0, LIMITS.files)) {
    total += size;
    if (total > LIMITS.total || Date.now() > until) return;
    const css = await readOwnFile(root, path.join(root, name), LIMITS.bytes).catch(() => null);
    if (css) yield { name: name.split(path.sep).join('/'), css };
  }
}
