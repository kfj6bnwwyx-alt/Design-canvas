import fs from 'node:fs/promises';
import path from 'node:path';
import { asRecord, readJson } from './files.ts';

// The pages a project's route files make, for the frameworks whose routes are files (SPEC.md "Adding pages"). Only
// the folders' and files' names are read, never a file's contents and never run: a static route is a path made of its
// names, and anything with a dynamic part (`[id]`) has no one address, so it's left out.

export type RouteKind = 'astro' | 'next-app' | 'next-pages' | 'sveltekit' | 'nuxt';

const LIMITS = { depth: 8, entries: 3000, routes: 300 };

interface Layout {
  /** Folders under the project, in the order they're looked for. */
  dirs: string[];
  /** The segment a file adds to the path ('' for none), or null when it isn't a page. */
  file: (name: string) => string | null;
}

/** A file that is a page by its own name: `about.astro` makes `about`, `index.astro` makes nothing. */
const named = (exts: RegExp) => (name: string) => {
  if (!exts.test(name)) return null;
  const base = name.replace(exts, '');
  return base === 'index' ? '' : base;
};

const pageFile = (pattern: RegExp) => (name: string) => (pattern.test(name) ? '' : null);

const LAYOUTS: Record<RouteKind, Layout> = {
  astro: { dirs: ['src/pages'], file: named(/\.(astro|md|mdx|html)$/) },
  'next-pages': { dirs: ['pages', 'src/pages'], file: named(/\.(tsx|jsx|ts|js|mdx)$/) },
  'next-app': { dirs: ['app', 'src/app'], file: pageFile(/^page\.(tsx|jsx|ts|js|mdx)$/) },
  sveltekit: { dirs: ['src/routes'], file: pageFile(/^\+page\.svelte$/) },
  nuxt: { dirs: ['pages', 'app/pages'], file: named(/\.vue$/) },
};

const isGroup = (name: string) => /^\(.*\)$/.test(name);
const isPrivate = (kind: RouteKind, name: string) => name.startsWith('_') && kind !== 'sveltekit' && kind !== 'nuxt';

/** What a folder adds to the path ('' for a group), or null where no static page can be: dynamic, private, a slot, an API. */
function folderSegment(kind: RouteKind, name: string): string | null {
  if (/[[\]]/.test(name) || name.startsWith('@') || name.startsWith('.') || isPrivate(kind, name)) return null;
  if (isGroup(name) && (kind === 'next-app' || kind === 'sveltekit')) return '';
  if (name === 'api' && kind === 'next-pages') return null;
  return name;
}

/** The path a file at `parts` (folders, then the file) makes, or null if it makes no static page. */
export function routeOf(kind: RouteKind, parts: string[]): string | null {
  const file = parts[parts.length - 1];
  const last = LAYOUTS[kind].file(file);
  if (last === null || /[[\]]/.test(file) || isPrivate(kind, file)) return null;
  const segments: string[] = [];
  for (const dir of parts.slice(0, -1)) {
    const segment = folderSegment(kind, dir);
    if (segment === null) return null;
    if (segment) segments.push(segment);
  }
  if (last) segments.push(last);
  return `/${segments.join('/')}`;
}

/** Every file under `dir` as its folders then its name, bounded in depth and number; no link is followed. */
async function walk(dir: string, budget: { left: number }, trail: string[] = []): Promise<string[][]> {
  if (trail.length >= LIMITS.depth || budget.left <= 0) return [];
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

/** The route kinds a package's dependencies name. */
export function kindsOf(has: (name: string) => boolean): RouteKind[] {
  const kinds: RouteKind[] = [];
  if (has('astro')) kinds.push('astro');
  if (has('next')) kinds.push('next-app', 'next-pages');
  if (has('@sveltejs/kit')) kinds.push('sveltekit');
  if (has('nuxt')) kinds.push('nuxt');
  return kinds;
}

/** The static pages the project's route files make, sorted; none when its framework's routes aren't files. */
export async function routeFilePaths(root: string): Promise<string[]> {
  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const budget = { left: LIMITS.entries };
  const routes = new Set<string>();
  for (const kind of kindsOf((name) => name in deps)) {
    for (const dir of LAYOUTS[kind].dirs) {
      for (const parts of await walk(path.join(root, dir), budget)) {
        const route = routeOf(kind, parts);
        if (route) routes.add(route);
      }
    }
  }
  return [...routes].sort().slice(0, LIMITS.routes);
}
