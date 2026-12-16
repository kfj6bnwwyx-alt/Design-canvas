import type { RouteReport } from './detect/routes.ts';

/**
 * What the routes the canvas can read say about a page, for an app whose dev server answers every path (catchAll.ts):
 * there, "the app serves it" proves nothing, but the project's own routes can.
 */
export type RouteVerdict =
  /** The page is one the project names. */
  | { kind: 'known' }
  /** The routes couldn't be read, so nothing can be said. */
  | { kind: 'unread' }
  /** A route with a param or a pattern could match it, so it may be a page. */
  | { kind: 'maybe' }
  /** The routes were read and the page isn't among them; `near` are those that are close to it. */
  | { kind: 'missing'; near: string[] };

const MAX_NEAR = 4;

/** A page as the routes name it: no query, no hash unless it's a hash route's, no slash at the end but the root's. */
export function routeKey(page: string): string {
  const [path, hash = ''] = page.replace(/\?[^#]*/, '').split(/(?=#)/, 2);
  const kept = hash.startsWith('#/') ? `${path.replace(/\/$/, '')}/${hash}`.replace(/\/{2,}/g, '/') : path;
  const clean = kept.length > 1 ? kept.replace(/\/$/, '') : kept;
  return clean || '/';
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

const lastSegment = (path: string) => path.split('/').filter(Boolean).at(-1) ?? '';

/** The pages that are nearly the one asked for: a few letters off, or the same last part somewhere else. */
export function closeRoutes(page: string, paths: string[]): string[] {
  const key = routeKey(page);
  const last = lastSegment(key);
  const reach = Math.max(2, Math.floor(key.length / 3));
  return paths
    .map((path) => ({ path, d: distance(key, path) }))
    .filter(({ path, d }) => d <= reach || (last !== '' && lastSegment(path) === last))
    .sort((a, b) => a.d - b.d || a.path.localeCompare(b.path))
    .slice(0, MAX_NEAR)
    .map(({ path }) => path);
}

/**
 * `shown` are pages the board already shows: a page someone has a screen of is a page, which no route list can
 * contradict. The root always is one.
 */
export function judgeRoute(page: string, routes: RouteReport, shown: string[] = []): RouteVerdict {
  const key = routeKey(page);
  if (key === '/' || shown.some((s) => routeKey(s) === key)) return { kind: 'known' };
  if (routes.paths.some((path) => routeKey(path) === key)) return { kind: 'known' };
  if (!routes.read) return { kind: 'unread' };
  if (routes.dynamic) return { kind: 'maybe' };
  return { kind: 'missing', near: closeRoutes(page, routes.paths) };
}

/** What promote_draft says when it won't swap, and how to go on if the page really is there. */
export function whyNotRoute(page: string, near: string[]): string {
  const close = near.length ? ` Close: ${near.join(', ')}.` : '';
  return (
    `The app answers every path, and the project's route files and router don't include ${page}.` +
    `${close} The draft is left as it is. Fix the path, or pass force: true if ${page} is a real page they ` +
    "don't show."
  );
}
