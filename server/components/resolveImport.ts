// Which of the project's files an import names, from the files there are: nothing is asked of the disk or of Node.

import path from 'node:path';
import type { Aliases } from '../detect/importAliases.ts';

const EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.vue', '.svelte', '.astro'];
/** A `.js` import in TypeScript is written for the `.ts` file it comes from. */
const WRITTEN_FOR: Record<string, string[]> = { '.js': ['.tsx', '.ts'], '.jsx': ['.tsx'], '.mjs': ['.mts'] };

/** The files a path may name, best first. */
function candidates(base: string): string[] {
  const ext = path.posix.extname(base);
  const written = (WRITTEN_FOR[ext] ?? []).map((to) => base.slice(0, -ext.length) + to);
  return [base, ...EXTENSIONS.map((e) => base + e), ...written, ...EXTENSIONS.map((e) => `${base}/index${e}`)];
}

/** The paths, from the project's folder, a specifier may stand for before any extension is tried. */
function bases(root: string, from: string, specifier: string, aliases: Aliases): string[] {
  if (specifier.startsWith('.')) return [path.posix.join(path.posix.dirname(from), specifier)];
  const aliased = aliases(specifier).map((to) => path.relative(root, to).split(path.sep).join('/'));
  // A leading `/` is from the project's root, as Vite takes it.
  return specifier.startsWith('/') ? [...aliased, path.posix.normalize(specifier.slice(1))] : aliased;
}

/** The file, relative to the project, that `specifier` in `from` names; null for a package or what isn't there. */
export function resolveImport(
  root: string,
  from: string,
  specifier: string,
  files: { has(file: string): boolean },
  aliases: Aliases,
): string | null {
  const plain = specifier.replace(/[?#].*$/, '');
  for (const base of bases(root, from, plain, aliases)) {
    const found = candidates(base).find((file) => files.has(file));
    if (found) return found;
  }
  return null;
}
