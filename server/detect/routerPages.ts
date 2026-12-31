import path from 'node:path';
import { readProjectFile } from '../ownFile.ts';
import { boundedTo, goThrough, noteUnread, notingUnread } from '../readBudget.ts';
import { hasBase, routerMode, routesInSource } from './routerSource.ts';
import { hasDynamicRoute, pagesOf, patternsOf, type RouteNode } from './routeTree.ts';
import { walk } from './walkFiles.ts';

// The pages a client-side router makes (React Router, Vue Router), for the apps whose routes are written in code
// rather than as files. Source files are read as text and never run, only in the project's own source folders and
// within a budget of files, bytes and time. A router's pages are left out rather than guessed when its base path is
// set or both a path router and a hash router are in use.

const FOLDERS = ['src', 'app'];
const SOURCE = /\.(?:tsx|jsx|ts|js|mjs)$/;
const NOT_SOURCE = /\.(?:test|spec|stories|d)\.\w+$|\.config\.\w+$/;
const LIMITS = { entries: 1500, files: 150, bytes: 200_000, millis: 15_000 };

/** The router libraries a package names. */
export const hasRouter = (has: (name: string) => boolean) =>
  has('react-router') || has('react-router-dom') || has('vue-router');

const isSourceFile = (parts: string[]) => {
  const name = parts.at(-1) ?? '';
  return SOURCE.test(name) && !NOT_SOURCE.test(name);
};

interface Source {
  file: string;
  text: string;
}

/** The route-looking source files under the project's source folders, as text, until the budget runs out. */
async function sources(root: string): Promise<Source[]> {
  const until = Date.now() + LIMITS.millis;
  const budget = { left: LIMITS.entries };
  const found: Source[] = [];
  for (const folder of FOLDERS) {
    const base = path.join(root, folder);
    for (const parts of (await walk(base, budget)).filter(isSourceFile)) {
      if (found.length >= LIMITS.files || Date.now() > until) return found;
      const text = await readProjectFile(path.join(base, ...parts), LIMITS.bytes).catch(() => null);
      if (text !== null && /[Rr]oute/.test(text)) found.push({ file: [folder, ...parts].join('/'), text });
    }
  }
  return found;
}

/** What a client-side router's source says: its static pages, and whether some route may match more than they list. */
export interface RouterRoutes {
  /** The static pages, as paths on the app: `/orders`, or `/#/orders` for a hash router. */
  paths: string[];
  /** Its param routes, the same way: `/orders/:id`, or `/#/orders/:id`. */
  patterns: string[];
  /** A route with a param, a splat or a computed path, so an address not in `paths` may still be a page. */
  dynamic: boolean;
  /** Whether the routes could be read at all: not with a base path, both kinds of router, or no route with a place found. */
  read: boolean;
}

/**
 * Whether a param route has a plain part too (`/orders/:id`). One that is nothing but params (`/:id`) may be a table that
 * is mounted under another (`/orders`) in a way the text doesn't show, and as it is would match every page of the app.
 */
const namesItsPlace = (pattern: string) => pattern.split('/').some((part) => part !== '' && !part.startsWith(':'));

/** The routes a project's client-side router has, read as text. */
export const routerRoutes = async (root: string): Promise<RouterRoutes> =>
  (await notingUnread(() => routesIn(root))).value;

/** The steps putting all the routes together may take: some 100,000 routes, by the length of their paths. */
const TOGETHER = 10_000_000;

/** The pages and patterns of the routes read; null when there are too many, or their paths are too long. */
function togetherRoutes(nodes: RouteNode[]) {
  const made = boundedTo(TOGETHER, () => ({
    pages: pagesOf(nodes),
    all: patternsOf(nodes),
    dynamic: hasDynamicRoute(nodes),
  }));
  if (made.read) return made.value;
  noteUnread('how the routes fit together');
  return null;
}

async function routesIn(root: string): Promise<RouterRoutes> {
  const found = await sources(root);
  const texts = found.map((s) => s.text);
  const mode = routerMode(texts);
  if (mode === 'mixed' || texts.some(hasBase)) return { paths: [], patterns: [], dynamic: false, read: false };
  // One whose routes can't be read may hold any: what it has isn't said, so nothing is taken to be missing.
  const unread: RouteNode[] = [{ path: null, unknown: true, children: [] }];
  const nodes: RouteNode[] = [];
  for (const { file, text } of found) {
    for (const node of goThrough(file, 'routes', text, routesInSource, unread)) nodes.push(node);
    // Between two files the canvas answers what waits.
    await new Promise((done) => setImmediate(done));
  }
  const made = togetherRoutes(nodes);
  if (!made) return { paths: [], patterns: [], dynamic: true, read: false };
  const { pages, all, dynamic } = made;
  const onApp = (path: string) => (mode === 'hash' ? `/#${path}` : path);
  const paths = pages.filter((p) => mode !== 'hash' || p !== '/').map(onApp);
  // With no plain page read, param routes alone say the router was read, but only those that name their place.
  const patterns = (paths.length ? all : all.filter(namesItsPlace)).map(onApp);
  return { paths, patterns, dynamic, read: paths.length > 0 || patterns.length > 0 };
}

/** The static pages a project's router makes, as paths on the app: `/orders`, or `/#/orders` for a hash router. */
export async function routerPagePaths(root: string): Promise<string[]> {
  return (await routerRoutes(root)).paths;
}
