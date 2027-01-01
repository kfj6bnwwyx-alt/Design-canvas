// Where in a source file a router's routes are written, and what kind of router it is, found as text and never run.

import { stickyAt } from '../textScan.ts';
import { declared } from './declared.ts';
import { readRouteArray } from './routeArrays.ts';
import { readRouteElements } from './routeJsx.ts';
import type { RouteNode } from './routeTree.ts';

/** Places an array of routes begins (each match ends on its `[`): a router made with one, a `routes:` key; and a framework `routes.ts`. */
const ARRAY_ANCHORS = [/\b(?:createBrowserRouter|createHashRouter|useRoutes)\s*\(\s*\[/g, /\broutes\s*:\s*\[/g];
const EXPORTED = /\bexport\s+default\s+\[/g;
/** A variable of routes; a name like `childRoutes` may hold only part of a tree, so it isn't taken. */
const ROUTES_NAME = /^(?:app|root|main)?[rR]outes$/;
/** An array as a value, or as what a call is given first. */
const ARRAY_VALUE = /=\s*(?:[\w$.]+\s*\(\s*)?\[/y;

/** `createBrowserRouter(routes, …)`: the variable it names, whose array is looked for by its declaration. */
const ROUTER_OF_NAME = /\b(?:createBrowserRouter|createHashRouter)\s*\(\s*([A-Za-z_$][\w$]*)\s*[,)]/g;

const MAX_ANCHORS = 40;

/** Where the arrays held by some variables open: the place of each one's `[`. */
function heldBy(src: string, isOne: (name: string) => boolean, value: RegExp): { name: string; at: number }[] {
  const array = stickyAt(src, value);
  const found: { name: string; at: number }[] = [];
  for (const { name, equals } of declared(src, /[=;]/g)) {
    const text = isOne(name) ? array(equals) : null;
    if (text) found.push({ name, at: equals + text.length - 1 });
  }
  return found;
}

function arrayStarts(src: string): number[] {
  const after = (anchor: RegExp) => [...src.matchAll(anchor)].map((m) => m.index + m[0].length - 1);
  const held = heldBy(src, (name) => ROUTES_NAME.test(name), ARRAY_VALUE).map(({ at }) => at);
  return [...new Set([...ARRAY_ANCHORS.flatMap(after), ...held, ...after(EXPORTED)])].slice(0, MAX_ANCHORS);
}

/** The arrays of routes held by variables that a router is made from: where each is first declared as one. */
function namedStarts(src: string): number[] {
  const names = new Set([...src.matchAll(ROUTER_OF_NAME)].map((m) => m[1]));
  const first = new Map<string, number>();
  if (names.size) {
    for (const { name, at } of heldBy(src, (n) => names.has(n), /=\s*\[/y)) if (!first.has(name)) first.set(name, at);
  }
  return [...first.values()].slice(0, MAX_ANCHORS);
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
const BASE = [/\bbasename\b/, /\bcreateWeb(?:Hash)?History\((?!\s*(?:\)|import\.meta\.env\.BASE_URL\s*\)))\s*\S/];

export const hasBase = (src: string): boolean => BASE.some((pattern) => pattern.test(src));
