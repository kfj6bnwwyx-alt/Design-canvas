import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_DEPTH = 8;

type Named = { name: string };

/** An order of a folder's entries that no disk has a part in: by their characters, as most give them already. */
export const byName = (a: Named, b: Named): number => Number(a.name > b.name) - Number(a.name < b.name);

/** The same as a person reads them, in no machine's own language. */
export const asRead = (a: Named, b: Named): number => a.name.localeCompare(b.name, 'en');

/** Every file under `dir` as its folders then its name, bounded in depth and number; no link is followed. */
export async function walk(dir: string, budget: { left: number }, trail: string[] = []): Promise<string[][]> {
  if (trail.length >= MAX_DEPTH || budget.left <= 0) return [];
  const entries = await fs.readdir(path.join(dir, ...trail), { withFileTypes: true }).catch(() => []);
  const found: string[][] = [];
  for (const entry of entries.sort(asRead)) {
    if (budget.left-- <= 0) break;
    if (entry.isFile()) found.push([...trail, entry.name]);
    else if (entry.isDirectory() && entry.name !== 'node_modules') {
      found.push(...(await walk(dir, budget, [...trail, entry.name])));
    }
  }
  return found;
}
