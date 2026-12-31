// The folders outside a project that its pages are made from too: a package of the same monorepo, a folder linked with
// `npm link` or `file:`, and what `paths` in `tsconfig.json` point at (importAliases.ts). Found from what the project
// declares, never by reading its code, so a bare `import '../../shared/x'` with none of these isn't.

import fs from 'node:fs/promises';
import path from 'node:path';
import { isProtectedRoot } from '../protectedRoot.ts';
import { asRecord, readJson } from './files.ts';
import { aliasTargets } from './importAliases.ts';

/** The most folders outside the project, so a workspace of hundreds of packages costs a bounded number of watchers. */
export const MAX_OUTSIDE = 20;
const FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
const PACKAGE_NAME = /^(?:@[\w.~-]+\/)?[\w~-][\w.~-]*$/;

const isWithin = (dir: string, parent: string) => dir === parent || dir.startsWith(parent + path.sep);

async function declared(dir: string): Promise<string[]> {
  const json = asRecord(await readJson(path.join(dir, 'package.json')));
  return FIELDS.flatMap((field) => Object.keys(asRecord(json[field]))).filter((name) => PACKAGE_NAME.test(name));
}

/** Where a package is really kept when it's a link to a folder rather than one installed, as Node finds it from `dir`. */
async function linkedFolder(dir: string, name: string): Promise<string | null> {
  for (let at = dir; ; at = path.dirname(at)) {
    const real = await fs.realpath(path.join(at, 'node_modules', name)).catch(() => null);
    if (real) return real.split(path.sep).includes('node_modules') ? null : real;
    if (at === path.dirname(at)) return null;
  }
}

/** Whether a folder may be listened to: outside the project, not one that holds it, nor a home or root folder. */
const mayWatch = (dir: string, root: string) => !isWithin(dir, root) && !isWithin(root, dir) && !isProtectedRoot(dir);

/** The linked packages the project depends on, and those they depend on. */
async function linkedPackages(root: string): Promise<string[]> {
  const found = new Set<string>();
  const queue = [root];
  for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
    const from = dir;
    const links = await Promise.all((await declared(dir)).map((name) => linkedFolder(from, name)));
    for (const link of links) {
      if (!link || found.has(link) || !mayWatch(link, root) || found.size > MAX_OUTSIDE) continue;
      found.add(link);
      queue.push(link);
    }
  }
  return [...found];
}

/** The folder a target of `paths` leads to, as it really is: a pattern's is what's before its `*`, a file's the one it's in. */
async function folderOf(target: string): Promise<string | null> {
  // `../shared/*` is of `../shared`, and `../shared/ui-*` too.
  const fixed = target.includes('*') ? path.dirname(`${target.split('*')[0]}x`) : target;
  const real = await fs.realpath(fixed).catch(() => null);
  if (!real) return null;
  return (await fs.stat(real)).isDirectory() ? real : path.dirname(real);
}

/** The folders `paths` name. */
async function aliasedFolders(root: string): Promise<string[]> {
  const folders = await Promise.all((await aliasTargets(root)).map(folderOf));
  return folders.filter((dir): dir is string => dir !== null && !dir.split(path.sep).includes('node_modules'));
}

/** The folders of code outside `root` that its pages may be made from, none inside another. `onMore`: there are others. */
export async function outsideCode(root: string, onMore?: () => void): Promise<string[]> {
  const real = await fs.realpath(root).catch(() => root);
  const linked = await linkedPackages(real);
  const all = [...linked, ...(await aliasedFolders(real))].filter((dir) => mayWatch(dir, real));
  const apart = [...new Set(all)].filter((dir) => !all.some((other) => other !== dir && isWithin(dir, other)));
  if (Math.max(linked.length, apart.length) > MAX_OUTSIDE) onMore?.();
  return apart.slice(0, MAX_OUTSIDE);
}
