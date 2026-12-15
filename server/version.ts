import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The canvas's own package: from `server/` when run from source, from `dist/server/` once built. */
const PACKAGE_NAME = 'visual-canvas';
const LEVELS = 3;

/** The version in the nearest package.json of the canvas itself above this file, or null when none is found. */
export function canvasVersion(from: string = import.meta.url): string | null {
  let dir = path.dirname(fileURLToPath(from));
  for (let level = 0; level < LEVELS; level++, dir = path.dirname(dir)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
        name?: unknown;
        version?: unknown;
      };
      if (pkg.name === PACKAGE_NAME && typeof pkg.version === 'string') return pkg.version;
    } catch {
      // No package.json here, or one that isn't JSON: look one folder up.
    }
  }
  return null;
}
