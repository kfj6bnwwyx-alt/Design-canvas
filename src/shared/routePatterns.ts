// The param routes a project's own code names (`/orders/:id`), and which of them an address is on (SPEC.md, section 1b):
// `/orders/1` and `/orders/2` are then one page for edits. It goes only by the routes that were read, never by the shape
// of an address, so with none read every address is its own page. The routes come from the server and are read as data.

import { isObject, str } from './guards.ts';
import { isHashRoute, isPath, pageKey, samePage } from './paths.ts';
import { storyId } from './stories.ts';

export const MAX_PATTERNS = 100;
const MAX_PATTERN = 200;
/** The most other addresses of its route an edit names (`EditElement.alsoOn`). */
export const MAX_ALSO_ON = 10;
const MAX_STATIC = 300;

/** What was read of a project's routes: its static pages, and its param routes, the one that wins first. */
export interface KnownRoutes {
  paths: string[];
  patterns: string[];
  /** Those of them the person keeps apart: each address is a page of its own (routeSetting.ts). */
  apart?: string[];
  /** The project's routes couldn't be read: two addresses are one route only where a person says so. */
  unread?: true;
}

export const NONE_READ: KnownRoutes = { paths: [], patterns: [] };

const PARAM = /^:[\w-]+$/;
const STATIC = /^[^:*?()[\]$#\s\\]+$/;

const segmentsOf = (path: string): string[] => path.replace(/^\/(#\/)?/, '').split('/');

/** Whether a route is matched on the `#/…` part of an address, as a hash router's is. */
const isHash = (route: string) => route.startsWith('/#/');

/** A route with at least one param, each a whole segment, and nothing else dynamic: `/orders/:id`, `/#/orders/:id`. */
export function isRoutePattern(v: unknown): v is string {
  if (!str(v, MAX_PATTERN) || !isPath(v)) return false;
  const segments = segmentsOf(v);
  return segments.some((s) => PARAM.test(s)) && segments.every((s) => PARAM.test(s) || STATIC.test(s));
}

const staticCount = (pattern: string) => segmentsOf(pattern).filter((s) => !PARAM.test(s)).length;

/** The order patterns are tried in: the one with the most static segments wins, then the first read (a stable sort). */
export const moreStaticFirst = (a: string, b: string): number => staticCount(b) - staticCount(a);

/** An address as a route sees it: the part the route matches, and what comes before and after it, as written. */
interface Split {
  before: string;
  matched: string;
  after: string;
}

function splitAddress(address: string, byHash: boolean): Split | null {
  const page = pageKey(address);
  if (byHash && !isHashRoute(page)) return null;
  const from = byHash ? page.indexOf('/', page.indexOf('#')) : 0;
  const rest = page.slice(from);
  const end = rest.search(byHash ? /\?/ : /[?#]/);
  return {
    before: page.slice(0, from),
    matched: end < 0 ? rest : rest.slice(0, end),
    after: end < 0 ? '' : rest.slice(end),
  };
}

const withoutSlash = (path: string) => (path.length > 1 ? path.replace(/\/$/, '') : path);

/** Whether a route's segments, static or params, are those of the matched part of an address. */
function fits(route: string, matched: string): boolean {
  const want = segmentsOf(withoutSlash(route));
  const got = segmentsOf(withoutSlash(matched));
  return want.length === got.length && want.every((s, i) => (PARAM.test(s) ? got[i] !== '' : s === got[i]));
}

/** The route a pattern makes of an address: the route, and its key; null when the address isn't on it. */
function onPattern(pattern: string, address: string, paths: readonly string[]): { route: string; key: string } | null {
  const split = splitAddress(address, isHash(pattern));
  if (!split || !fits(pattern, split.matched)) return null;
  // An address the routes name as it is (`/orders/new`) is that page, as it is for the router.
  if (paths.some((p) => isHash(p) === isHash(pattern) && fits(p, split.matched))) return null;
  return { route: pattern, key: `${split.before}\n${pattern}\n${split.after}` };
}

/** The param route an address is on, whether or not its addresses are one page for edits. */
function patternAt(known: KnownRoutes, address: string): { route: string; key: string } | null {
  // A story's page is Storybook's own, though `/:slug` would match it where Storybook shares the app's package.
  if (storyId(address) !== null) return null;
  for (const pattern of known.patterns) {
    const at = onPattern(pattern, address, known.paths);
    if (at) return at;
  }
  return null;
}

/**
 * The param route an address shares its edits by, with what tells its pages apart (the query is kept as written), or
 * null. A route kept apart is none, and its addresses don't fall to the next pattern that fits.
 */
export function routeAt(known: KnownRoutes, address: string): { route: string; key: string } | null {
  const at = patternAt(known, address);
  return at && !known.apart?.includes(at.route) ? at : null;
}

/** The param route an address is on that the person keeps apart, or null. */
export function apartAt(known: KnownRoutes, address: string): string | null {
  const route = patternAt(known, address)?.route;
  return route !== undefined && known.apart?.includes(route) ? route : null;
}

/** Whether two addresses are one page for edits: the same page, or two addresses of one param route that was read. */
export function sameRoute(known: KnownRoutes, a: string, b: string): boolean {
  if (samePage(a, b)) return true;
  const at = routeAt(known, a);
  return at !== null && at.key === routeAt(known, b)?.key;
}

/**
 * The route two addresses would be on if the one segment they differ in were a param (`/orders/:id`): null where they
 * differ in more, where nothing else is in the path (`/about` and `/pricing` are no route), or in the query. It says
 * only what a person can be asked; nothing is grouped by it.
 */
export function patternBetween(a: string, b: string): string | null {
  const byHash = isHashRoute(pageKey(a));
  const [one, two] = [splitAddress(a, byHash), splitAddress(b, byHash)];
  if (!one || !two || byHash !== isHashRoute(pageKey(b))) return null;
  const [mine, theirs] = [one, two].map((s) => segmentsOf(withoutSlash(s.matched)));
  const differ = mine.flatMap((s, i) => (s === theirs[i] ? [] : [i]));
  if (mine.length < 2 || mine.length !== theirs.length || differ.length !== 1) return null;
  const pattern = `${byHash ? '/#' : ''}/${mine.map((s, i) => (i === differ[0] ? ':id' : s)).join('/')}`;
  return isRoutePattern(pattern) && sameRoute({ paths: [], patterns: [pattern] }, a, b) ? pattern : null;
}

/** The routes in a server's answer. Any that weren't read, or not wholly, are none: nothing is grouped on a guess. */
export function parseRoutes(body: unknown): KnownRoutes {
  if (!isObject(body) || body.read !== true) return NONE_READ;
  const { paths, patterns } = body;
  if (!Array.isArray(paths) || !Array.isArray(patterns) || paths.length > MAX_STATIC) return NONE_READ;
  return {
    paths: paths.filter(isPath),
    patterns: patterns.filter(isRoutePattern).sort(moreStaticFirst).slice(0, MAX_PATTERNS),
  };
}
