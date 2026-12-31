// The pages a tree of routes makes, whatever router it was read from (React Router, Vue Router): each route has a
// path relative to its parent's, or none (a layout), and a route is a page to offer only where it has one address.

import { spend } from '../readBudget.ts';

/** What a route costs of the reading's share, besides its path's length, which each under it goes over again. */
const PER_ROUTE = 20;

export interface RouteNode {
  /** The route's own path; null for a layout with none. */
  path: string | null;
  /** An index route: the page at its parent's path. */
  index?: boolean;
  /** Read as something that isn't one page we know (a path computed in code, a redirect): it and what's under it are left out. */
  unknown?: boolean;
  children: RouteNode[];
}

/** A param, a splat, an optional segment or a pattern: the route has no one address. */
const isDynamic = (path: string) => /[:*?()[\]$]/.test(path);

/** `base` and a relative `path` joined; an absolute path stands alone. No trailing slash, none doubled. */
export function joinPath(base: string, path: string): string {
  const joined = path.startsWith('/') ? path : `${base}/${path}`;
  spend(joined.length);
  return `/${joined.split('/').filter(Boolean).join('/')}`;
}

/** A node that has no path of its own to add (a layout, or an empty path). */
const pathless = (node: RouteNode) => node.path === null || node.path === '';

/** Whether a route at its own path is a page: it renders there alone, or it has an index route to fill its outlet. */
const isPage = (node: RouteNode) => node.children.length === 0 || node.children.some((c) => c.index && !c.unknown);

/** A param that is a whole segment (`:id`): the only dynamic part a pattern may have. */
const PARAM = /^:[\w-]+$/;

/** Whether a path has a dynamic part a pattern can't say: a splat, an optional segment, a regex, a param mixed with text. */
const isUnpatterned = (path: string) => path.split('/').some((part) => isDynamic(part) && !PARAM.test(part));

/** `skips`: the routes, by their own path, to leave out with everything under them. */
function collect(nodes: RouteNode[], base: string, out: Set<string>, skips: (path: string) => boolean): void {
  for (const node of nodes) {
    spend(PER_ROUTE);
    if (node.unknown) continue;
    if (node.index) {
      out.add(base);
      continue;
    }
    if (!pathless(node) && skips(node.path ?? '')) continue;
    const here = pathless(node) ? base : joinPath(base, node.path ?? '');
    if (!pathless(node) && isPage(node)) out.add(here);
    collect(node.children, here, out, skips);
  }
}

/** A catch-all for what no route matches (a not-found page): it makes no page, and it says nothing of the others. */
const isNotFound = (path: string) => path === '*' || path === '/*';

/**
 * Whether some route may match addresses the pages don't list: one with a param, a splat or a pattern in its path, or
 * one read as something we can't say (a computed path, a redirect). A bare `*` for a not-found page doesn't count.
 */
export function hasDynamicRoute(nodes: RouteNode[]): boolean {
  return nodes.some((node) => {
    spend(PER_ROUTE);
    const own = node.path ?? '';
    if (node.unknown || (!node.index && isDynamic(own) && !isNotFound(own))) return true;
    return hasDynamicRoute(node.children);
  });
}

/** The static paths the routes make, each once, in the order they're first reached. The root is '/'. */
export function pagesOf(nodes: RouteNode[]): string[] {
  const out = new Set<string>();
  collect(nodes, '', out, isDynamic);
  return [...new Set([...out].map((p) => p || '/'))];
}

/** The param routes among them, as patterns (`/orders/:id`), each once, in the order they're first reached. */
export function patternsOf(nodes: RouteNode[]): string[] {
  const out = new Set<string>();
  collect(nodes, '', out, isUnpatterned);
  return [...out].filter((p) => p.includes('/:'));
}
