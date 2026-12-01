import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFile } from '../detect/files.ts';

/** The built files a publish uses: the viewer's page and what it loads, and the inspector that only reads, which it
 * copies, and what records a picture's elements, which it runs. */
export interface Built {
  viewer: string;
  inspector: string;
  capture: string;
}

/**
 * The canvas's own folder, the nearest one up with a package.json. From source this runs in server/publish/, and
 * bundled in dist/server/, where dist/ has none.
 */
export async function canvasRoot(from: string, exists = isFile): Promise<string> {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (await exists(path.join(dir, 'package.json'))) return dir;
    if (path.dirname(dir) === dir) throw new Error(`The canvas's own folder wasn't found above ${from}.`);
  }
}

export async function builtFiles(): Promise<Built> {
  const root = await canvasRoot(path.dirname(fileURLToPath(import.meta.url)));
  return {
    viewer: path.join(root, 'dist/viewer'),
    inspector: path.join(root, 'dist/inspector-view.js'),
    capture: path.join(root, 'dist/inspector-capture.js'),
  };
}

/** Every file in a folder and the folders in it, by path relative to it with `/` between parts. Links are left out. */
export async function filesIn(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    out.push(path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
  }
  return out.sort();
}
