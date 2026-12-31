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

/** The folder of the project's own that git runs hooks from, where its config names one. */
export function gitHooks(root: string): string[] {
  const named = /^\s*hookspath\s*=\s*"?([^"\n]+?)"?\s*$/im.exec(textOf(path.join(root, '.git/config')))?.[1];
  const at = named && path.relative(root, path.resolve(root, named));
  return at && !at.startsWith('..') && !path.isAbsolute(at) && !/[*?[\]]/.test(at) ? [at] : [];
}
