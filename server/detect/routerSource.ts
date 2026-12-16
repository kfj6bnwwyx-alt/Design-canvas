// Where in a source file a router's routes are written, and what kind of router it is, found as text and never run.

import { readRouteArray } from './routeArrays.ts';
import { readRouteElements } from './routeJsx.ts';
import type { RouteNode } from './routeTree.ts';

/** Places an array of routes begins (each match ends on its `[`): a router made with one, a `routes:` key, a variable named `routes` (a name like `childRoutes` may hold only part of a tree, so it isn't taken), a framework `routes.ts`. */
const ARRAY_ANCHORS = [
  /\b(?:createBrowserRouter|createHashRouter|useRoutes)\s*\(\s*\[/g,
  /\broutes\s*:\s*\[/g,
  /\b(?:const|let|var)\s+(?:app|root|main)?[rR]outes\s*(?::[^=;]*)?=\s*(?:[\w$.]+\s*\(\s*)?\[/g,
  /\bexport\s+default\s+\[/g,
];

/** `createBrowserRouter(routes, …)`: the variable it names, whose array is looked for by its declaration. */
const ROUTER_OF_NAME = /\b(?:createBrowserRouter|createHashRouter)\s*\(\s*([A-Za-z_$][\w$]*)\s*[,)]/g;

const MAX_ANCHORS = 40;

function arrayStarts(src: string): number[] {
  const starts = new Set<number>();
  for (const anchor of ARRAY_ANCHORS) {
    for (const m of src.matchAll(anchor)) {
      if (starts.size >= MAX_ANCHORS) break;
      starts.add(m.index + m[0].length - 1);
    }
  }
  return [...starts];
}

/** The arrays of routes held by variables that a router is made from. */
function namedStarts(src: string): number[] {
  const starts: number[] = [];
  for (const m of src.matchAll(ROUTER_OF_NAME)) {
    const decl = new RegExp(`\\b(?:const|let|var)\\s+${m[1].replace(/\$/g, '\\$')}\\b[^=;]*=\\s*\\[`).exec(src);
    if (decl) starts.push(decl.index + decl[0].length - 1);
  }
  return starts;
}

/** Every route written in a source file: arrays of route objects or calls, and `<Route>` elements. */
export function routesInSource(src: string): RouteNode[] {
  const out: RouteNode[] = [];
  const seen = new Set<number>();
  for (const at of [...arrayStarts(src), ...namedStarts(src)]) {
    if (seen.has(at)) continue;
    seen.add(at);
    out.push(...readRouteArray(src, at));
  }
  if (/<Route[\s/>]/.test(src)) out.push(...readRouteElements(src));
  return out;
}

export type RouterMode = 'history' | 'hash' | 'mixed';

const HASH = /\b(?:HashRouter|createHashRouter|createWebHashHistory)\b/;
const HISTORY = /\b(?:BrowserRouter|createBrowserRouter|createWebHistory)\b/;

/** How a project's router puts its pages in the address: by path, by the hash, or both (so nothing can be said). */
export function routerMode(sources: string[]): RouterMode {
  const hash = sources.some((s) => HASH.test(s));
  const history = sources.some((s) => HISTORY.test(s));
  if (hash && history) return 'mixed';
  return hash ? 'hash' : 'history';
}

/** Routes at a base (`basename`, a history made with a base path) would be listed at addresses they don't have. */
const BASE = [/\bbasename\b/, /\bcreateWeb(?:Hash)?History\(\s*(?!\s*\)|import\.meta\.env\.BASE_URL\s*\))\S/];

export const hasBase = (src: string): boolean => BASE.some((pattern) => pattern.test(src));
