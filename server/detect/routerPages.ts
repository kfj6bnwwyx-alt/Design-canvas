import fs from 'node:fs/promises';
import path from 'node:path';
import { hasBase, routerMode, routesInSource } from './routerSource.ts';
import { pagesOf } from './routeTree.ts';
import { walk } from './walkFiles.ts';

// The pages a client-side router makes (React Router, Vue Router), for the apps whose routes are written in code
// rather than as files. Source files are read as text and never run, only in the project's own source folders and
// within a budget of files, bytes and time. A router's pages are left out rather than guessed when its base path is
// set or both a path router and a hash router are in use.

const FOLDERS = ['src', 'app'];
const SOURCE = /\.(?:tsx|jsx|ts|js|mjs)$/;
const NOT_SOURCE = /\.(?:test|spec|stories|d)\.\w+$|\.config\.\w+$/;
const LIMITS = { entries: 1500, files: 150, bytes: 200_000, millis: 1500 };

/** The router libraries a package names. */
export const hasRouter = (has: (name: string) => boolean) =>
  has('react-router') || has('react-router-dom') || has('vue-router');

async function readSource(file: string): Promise<string | null> {
  const size = (await fs.stat(file).catch(() => null))?.size ?? Infinity;
  if (size > LIMITS.bytes) return null;
  return fs.readFile(file, 'utf8').catch(() => null);
}

const isSourceFile = (parts: string[]) => {
  const name = parts.at(-1) ?? '';
  return SOURCE.test(name) && !NOT_SOURCE.test(name);
};

/** The route-looking source files under the project's source folders, as text, until the budget runs out. */
async function sources(root: string): Promise<string[]> {
  const until = Date.now() + LIMITS.millis;
  const budget = { left: LIMITS.entries };
  const texts: string[] = [];
  for (const folder of FOLDERS) {
    const base = path.join(root, folder);
    for (const parts of (await walk(base, budget)).filter(isSourceFile)) {
      if (texts.length >= LIMITS.files || Date.now() > until) return texts;
      const text = await readSource(path.join(base, ...parts));
      if (text !== null && /[Rr]oute/.test(text)) texts.push(text);
    }
  }
  return texts;
}

/** The static pages a project's router makes, as paths on the app: `/orders`, or `/#/orders` for a hash router. */
export async function routerPagePaths(root: string): Promise<string[]> {
  const texts = await sources(root);
  const mode = routerMode(texts);
  if (mode === 'mixed' || texts.some(hasBase)) return [];
  const pages = pagesOf(texts.flatMap(routesInSource));
  return mode === 'hash' ? pages.filter((p) => p !== '/').map((p) => `/#${p}`) : pages;
}
