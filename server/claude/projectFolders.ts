// Reading a project's folders to say what a run's commands can't write (keptPatterns.ts, keptPaths.ts). Nothing here
// throws: a folder that can't be read has nothing in it.

import fs from 'node:fs';
import path from 'node:path';

export const entriesOf = (dir: string): fs.Dirent[] => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};

export const textOf = (file: string): string => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** The longest line of git's config that could name a folder. */
const MAX_LINE = 1000;

/** What a line of git's config sets `hooksPath` to: its name and value apart, so a line is gone over once. */
function hooksPathOf(line: string): string | null {
  const at = line.length > MAX_LINE ? -1 : line.indexOf('=');
  if (at < 0 || line.slice(0, at).trim().toLowerCase() !== 'hookspath') return null;
  const value = line.slice(at + 1).trim();
  // What follows the closing quote, or a mark outside quotes, is a comment.
  return value.startsWith('"') ? value.slice(1).split('"')[0] : value.split(/[#;]/)[0].trim();
}

/** The folder of the project's own that git runs hooks from, where its config names one. The last one is git's. */
export function gitHooks(root: string): string[] {
  const lines = textOf(path.join(root, '.git/config')).split('\n');
  const named = lines.map(hooksPathOf).findLast((value) => value);
  const at = named && path.relative(root, path.resolve(root, named));
  return at && !at.startsWith('..') && !path.isAbsolute(at) && !/[*?[\]]/.test(at) ? [at] : [];
}
