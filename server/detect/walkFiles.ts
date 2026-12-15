import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_DEPTH = 8;

/** Every file under `dir` as its folders then its name, bounded in depth and number; no link is followed. */
export async function walk(dir: string, budget: { left: number }, trail: string[] = []): Promise<string[][]> {
  if (trail.length >= MAX_DEPTH || budget.left <= 0) return [];
  const entries = await fs.readdir(path.join(dir, ...trail), { withFileTypes: true }).catch(() => []);
  const found: string[][] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (budget.left-- <= 0) break;
    if (entry.isFile()) found.push([...trail, entry.name]);
    else if (entry.isDirectory() && entry.name !== 'node_modules') {
      found.push(...(await walk(dir, budget, [...trail, entry.name])));
    }
  }
  return found;
}
