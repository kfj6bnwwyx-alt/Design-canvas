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

/** As many links as an operating system follows before it calls them a circle. */
const MAX_LINKS = 40;

const linkTarget = (file: string): string | null => {
  try {
    return fs.readlinkSync(file);
  } catch {
    return null;
  }
};

/**
 * The file that writing to this path would write, whether it's there yet or not: unlike `realPath` it follows a link
 * that leads nowhere yet, so two names for one file still to be made are known to be the same.
 */
export function writtenFile(file: string, links = MAX_LINKS): string {
  try {
    return fs.realpathSync(file);
  } catch {
    const parent = path.dirname(file);
    const target = linkTarget(file);
    if (target !== null && links > 0) return writtenFile(path.resolve(writtenFile(parent, links), target), links - 1);
    return parent === file ? file : path.join(writtenFile(parent, links), path.basename(file));
  }
}
