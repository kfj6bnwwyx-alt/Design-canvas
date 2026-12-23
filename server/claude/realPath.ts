import fs from 'node:fs';
import path from 'node:path';

const isLink = (file: string) => {
  try {
    return fs.lstatSync(file).isSymbolicLink();
  } catch {
    return false;
  }
};

/**
 * Where a path really leads, for a file that may not exist yet. Null for a link that leads nowhere yet: writing through
 * one creates its target, wherever that is.
 */
export function realPath(file: string): string | null {
  try {
    return fs.realpathSync(file);
  } catch {
    if (isLink(file)) return null;
    const parent = path.dirname(file);
    if (parent === file) return file;
    const real = realPath(parent);
    return real && path.join(real, path.basename(file));
  }
}
