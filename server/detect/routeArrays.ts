// Routes written as an array, read from source text and never run: objects (`{ path: 'about', children: [...] }`, as
// React Router's `createBrowserRouter` and Vue Router's `routes` take them) and, in the same array, the calls of React
// Router's framework `routes.ts` (`route('about', 'file.tsx')`, `index(...)`, `layout(...)`, `prefix(...)`).

import { spend } from '../readBudget.ts';
import { isPartial, type Lit, readLiteralAt, stringAt, unitEnd } from './jsLiteral.ts';
import type { RouteNode } from './routeTree.ts';

const MAX_DEPTH = 8;
const isRecord = (v: Lit | undefined): v is { [key: string]: Lit } =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A route object read as data. Anything we can't tell is one page is `unknown`, so it and its children are left out. */
export function nodeOfObject(lit: { [key: string]: Lit }, depth = 0): RouteNode {
  const path = lit.path;
  const unreadable = depth > MAX_DEPTH || (path !== undefined && typeof path !== 'string') || 'redirect' in lit;
  const children = Array.isArray(lit.children)
    ? lit.children.filter(isRecord).map((c) => nodeOfObject(c, depth + 1))
    : [];
  // `index: true` reads as SKIPPED (the reader takes `true` for a name), so the key's being there is what counts. A Vue
  // child with an empty path and nothing under it is its parent's index too.
  const index = 'index' in lit || (path === '' && children.length === 0);
  return {
    path: typeof path === 'string' ? path : null,
    index: index || undefined,
    unknown: unreadable || isPartial(lit) || undefined,
    children,
  };
}

const space = (src: string, at: number): number => {
  let i = at;
  while (i < src.length) {
    spend();
    if (/\s/.test(src[i])) i++;
    else if (src.startsWith('//', i) || src.startsWith('/*', i)) i = unitEnd(src, i);
    else break;
  }
  return i;
};

/** The spans of a call's arguments, from just after its `(`; `end` is just after its `)`. */
function argSpans(src: string, open: number): { args: [number, number][]; end: number } {
  const args: [number, number][] = [];
  let at = space(src, open + 1);
  let start = at;
  while (at < src.length && src[at] !== ')') {
    if (src[at] === ',') {
      args.push([start, at]);
      start = space(src, at + 1);
      at = start;
    } else at = unitEnd(src, at);
  }
  if (at > start) args.push([start, at]);
  return { args, end: at + 1 };
}

const plainString = (src: string, [from, to]: [number, number]): string | null => {
  const read = stringAt(src, from);
  return read && space(src, read.end) >= to ? read.text : null;
};

const arrayAt = (src: string, [from]: [number, number]): number | null => (src[from] === '[' ? from : null);

function childrenIn(src: string, args: [number, number][], depth: number): RouteNode[] {
  const last = args[args.length - 1];
  const at = last ? arrayAt(src, last) : null;
  return at === null ? [] : readRouteArray(src, at, depth + 1);
}

/** A framework `routes.ts` call as a route, or null for a call that isn't one of its helpers. */
function nodeOfCall(src: string, name: string, open: number, depth: number): { node: RouteNode; end: number } | null {
  const { args, end } = argSpans(src, open);
  const children = childrenIn(src, args, depth);
  if (name === 'index') return { node: { path: null, index: true, children: [] }, end };
  if (name === 'layout') return { node: { path: null, children }, end };
  if (name !== 'route' && name !== 'prefix') return null;
  const path = args[0] ? plainString(src, args[0]) : null;
  return { node: { path, unknown: path === null || undefined, children }, end };
}

/** One element of an array: an object, or a call of a route helper; its node and where it ends, or null past what we read. */
function element(src: string, at: number, depth: number): { node: RouteNode | null; end: number } {
  if (src[at] === '{') {
    const end = unitEnd(src, at);
    // Read no further than its own end, or brackets that don't match would have each object read all the rest.
    const lit = readLiteralAt(src.slice(at, end), 0);
    return { node: isRecord(lit) ? nodeOfObject(lit, depth) : null, end };
  }
  const call = /^(?:\.\.\.)?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(src.slice(at, at + 80));
  if (call) {
    const open = at + call[0].length - 1;
    const made = nodeOfCall(src, call[1], open, depth);
    if (made) return made;
    return { node: null, end: argSpans(src, open).end };
  }
  return { node: null, end: unitEnd(src, at) };
}

/** The routes of the array that begins at `at` (its `[`). Elements that aren't routes are left out. */
export function readRouteArray(src: string, at: number, depth = 0): RouteNode[] {
  const out: RouteNode[] = [];
  if (depth > MAX_DEPTH) return out;
  let i = space(src, at + 1);
  while (i < src.length && src[i] !== ']') {
    if (src[i] === ',') i = space(src, i + 1);
    else {
      const got = element(src, i, depth);
      if (got.node) out.push(got.node);
      i = space(src, Math.max(got.end, i + 1));
    }
  }
  return out;
}
