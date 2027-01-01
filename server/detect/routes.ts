import path from 'node:path';
import { isRoutePattern, MAX_PATTERNS, moreStaticFirst } from '../../src/shared/routePatterns.ts';
import { asRecord, readJson } from './files.ts';
import { hasRouter, routerRoutes } from './routerPages.ts';
import { walk } from './walkFiles.ts';

// The pages a project's route files make, for the frameworks whose routes are files (SPEC.md "Adding pages"). Only
// the folders' and files' names are read, never a file's contents and never run: a static route is a path made of its
// names, and anything with a dynamic part (`[id]`) has no one address, so it's left out. Where the routes are written
// in code instead (React Router, Vue Router), `routerPages.ts` reads them as text.

export type RouteKind = 'astro' | 'next-app' | 'next-pages' | 'sveltekit' | 'nuxt';

const LIMITS = { entries: 3000, routes: 300 };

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
  'next-pages': {
    dirs: ['pages', 'src/pages'],
    file: named(/\.(tsx|jsx|ts|js|mdx)$/),
  },
  'next-app': {
    dirs: ['app', 'src/app'],
    file: pageFile(/^page\.(tsx|jsx|ts|js|mdx)$/),
  },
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

/** The route a file at `parts` makes when each dynamic part is a whole `[param]`, as a pattern (`/orders/:id`), or null. */
export function patternOf(kind: RouteKind, parts: string[]): string | null {
  const route = routeOf(
    kind,
    parts.map((part) => part.replace(/^\[([\w-]+)\](?=\.\w+$|$)/, ':$1')),
  );
  return route?.includes('/:') ? route : null;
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

/** What a project's routes say of which pages there are: the static ones, and whether some route may match more. */
export interface RoutePages {
  /** The static pages, sorted. */
  paths: string[];
  /** A route with a dynamic part (`[id]`, a param, a splat), so an address not in `paths` may still be a page. */
  dynamic: boolean;
  /** Whether the routes could be read: some were found, and none were left unread for want of room. */
  read: boolean;
}

export interface RouteReport extends RoutePages {
  /** The param routes (`/orders/:id`), those with the most static parts first; routes of any other dynamic kind are left out. */
  patterns: string[];
}

/** Whether a file is a page whose address has a dynamic part, which `routeOf` leaves out. */
const isDynamicPage = (kind: RouteKind, parts: string[]) =>
  LAYOUTS[kind].file(parts[parts.length - 1]) !== null && parts.some((part) => /[[\]]/.test(part));

interface FileRoutes {
  paths: string[];
  patterns: string[];
  dynamic: boolean;
  /** Some route files were found and the search didn't run out of room. */
  read: boolean;
}

/** Every page file's parts under the folders a framework's routes are in, with the framework. */
async function* routeFiles(root: string, kinds: RouteKind[], budget: { left: number }) {
  for (const kind of kinds) {
    for (const dir of LAYOUTS[kind].dirs) {
      for (const parts of await walk(path.join(root, dir), budget)) yield { kind, dir, parts };
    }
  }
}

/** Files the framework shows round pages, or in place of one, wherever its routes are. */
const AROUND: Partial<Record<RouteKind, RegExp>> = {
  'next-app': /(^|\/)(layout|template|loading|error|global-error|not-found|default)\.(tsx|jsx|ts|js)$/,
  'next-pages': /^_(app|document|error)\.(tsx|jsx|ts|js)$/,
  sveltekit: /(^|\/)\+(layout|error)\.svelte$/,
};

/** Those of them that go round pages; the others are shown in place of one, or are the document itself. */
const WRAPS: Partial<Record<RouteKind, RegExp>> = {
  'next-app': /(^|\/)(layout|template)\.(tsx|jsx|ts|js)$/,
  'next-pages': /^_app\.(tsx|jsx|ts|js)$/,
  sveltekit: /(^|\/)\+layout\.svelte$/,
};

/** Whether a file of the routes' folder goes round the pages beside and under it: none in a private folder does. */
const wrapsAt = (kind: RouteKind, parts: string[]): boolean =>
  (WRAPS[kind]?.test(parts.join('/')) ?? false) && !parts.slice(0, -1).some((p) => isPrivate(kind, p));

/** A file the framework shows by where it is, relative to the project, with `/`. */
export interface RouteFile {
  file: string;
  /** What it is round pages, rather than one. */
  around: boolean;
  /** It goes round pages, by the framework's own name for it. */
  wraps?: true;
  /** The address it makes, or the pattern of them; null for one that can't be written as either. */
  route: string | null;
}

/** The files that a framework shows by where they are (dynamic pages too). */
export async function routeFilesOf(root: string): Promise<RouteFile[]> {
  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const found = new Map<string, RouteFile>();
  const kinds = kindsOf((name) => name in deps);
  for await (const { kind, dir, parts } of routeFiles(root, kinds, { left: LIMITS.entries })) {
    const file = [dir, ...parts].join('/');
    const around = AROUND[kind]?.test(parts.join('/')) ?? false;
    const isPage = LAYOUTS[kind].file(parts[parts.length - 1]) !== null && !parts.some((p) => isPrivate(kind, p));
    if (!around && !isPage) continue;
    const route = around ? null : (routeOf(kind, parts) ?? patternOf(kind, parts));
    found.set(file, { file, around, ...(wrapsAt(kind, parts) && { wraps: true }), route });
  }
  return [...found.values()].sort((a, b) => a.file.localeCompare(b.file));
}

/** The pages the project's route files make, for the frameworks it has. */
async function fileRoutes(root: string, has: (name: string) => boolean): Promise<FileRoutes> {
  const budget = { left: LIMITS.entries };
  const routes = new Set<string>();
  const patterns = new Set<string>();
  let dynamic = false;
  for await (const { kind, parts } of routeFiles(root, kindsOf(has), budget)) {
    const route = routeOf(kind, parts);
    if (route) routes.add(route);
    const pattern = patternOf(kind, parts);
    if (pattern) patterns.add(pattern);
    dynamic ||= !route && isDynamicPage(kind, parts);
  }
  const read = (routes.size > 0 || dynamic) && budget.left > 0;
  return { paths: [...routes], patterns: [...patterns], dynamic, read };
}

/** The patterns to go by: each once, the most telling first, within the limits. */
const patternsIn = (found: string[]): string[] =>
  [...new Set(found)].filter(isRoutePattern).sort(moreStaticFirst).slice(0, MAX_PATTERNS);

/** The routes the project's files and its client-side router make. Only text and names are read, nothing is run. */
export async function routeReport(root: string): Promise<RouteReport> {
  const pkg = await readJson(path.join(root, 'package.json'));
  const deps = { ...asRecord(pkg?.dependencies), ...asRecord(pkg?.devDependencies) };
  const has = (name: string) => name in deps;
  const files = await fileRoutes(root, has);
  const router = hasRouter(has) ? await routerRoutes(root) : { paths: [], patterns: [], dynamic: false, read: false };
  const paths = [...new Set([...files.paths, ...router.paths])].sort();
  return {
    paths: paths.slice(0, LIMITS.routes),
    patterns: patternsIn([...files.patterns, ...router.patterns]),
    dynamic: files.dynamic || router.dynamic,
    read: (files.read || router.read) && paths.length <= LIMITS.routes,
  };
}

/** The static pages the project's route files make and its client-side router names in code, sorted. */
export async function routeFilePaths(root: string): Promise<string[]> {
  return (await routeReport(root)).paths;
}
