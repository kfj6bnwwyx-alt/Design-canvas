// What the person has said of the project's param routes (SPEC.md, section 1b), kept in `.canvas/routes.json`:
// `{ "apart": ["/orders/:id"], "same": [] }`. A route in `apart` has every address as a page of its own for edits; one in
// `same` is a route the project's code couldn't be read to have, which a person has said is one. The
// file comes with a clone, so it's read as untrusted; all it decides is which screens share previews and edits. One that
// can't be read whole is a problem, never an empty one: nothing is grouped until it's put right, since a route meant to
// be kept apart would be joined.

import { isObject } from './guards.ts';
import { isPath } from './paths.ts';
import { isRoutePattern, type KnownRoutes, moreStaticFirst, NONE_READ, parseRoutes } from './routePatterns.ts';

/** The file, in the project's `.canvas/`. Shared through git, as the edits it groups are. */
export const ROUTES_FILE = 'routes.json';
export const MAX_ROUTE_ENTRIES = 50;

/** The two lists of the file. */
export interface RouteLists {
  /** Param routes whose addresses are each a page of their own. */
  apart: string[];
  /** Routes a person has said are one, where the project's own couldn't be read. */
  same: string[];
}

export interface RouteSetting extends RouteLists {
  /** Why the setting can't be used, as a sentence for the person; null when it can. */
  problem: string | null;
}

export const NO_ROUTE_SETTING: RouteSetting = { apart: [], same: [], problem: null };

const stopped = (why: string): RouteSetting => ({
  ...NO_ROUTE_SETTING,
  problem: `.canvas/${ROUTES_FILE} ${why}, so edits aren’t shared between the pages of a route until it’s put right.`,
});

export const unreadableRouteSetting = (): RouteSetting => stopped('can’t be read');

const LISTS = ['apart', 'same'] as const;

/** What is wrong with one of the lists, or null. */
function listProblem(name: string, list: unknown): string | null {
  if (list === undefined) return null;
  if (!Array.isArray(list)) return `has a “${name}” that isn’t a list`;
  if (list.length > MAX_ROUTE_ENTRIES) return `has more than ${MAX_ROUTE_ENTRIES} routes in “${name}”`;
  const bad = list.find((r) => !isRoutePattern(r));
  return bad === undefined ? null : `has “${String(bad).slice(0, 60)}”, which isn’t a route like /orders/:id`;
}

const once = (list: unknown): string[] => (Array.isArray(list) ? [...new Set(list as string[])] : []);

/** The setting from parsed JSON. */
function settingFrom(body: unknown): RouteSetting {
  if (!isObject(body)) return stopped('isn’t an object with the lists “apart” and “same”');
  const problem = LISTS.map((name) => listProblem(name, body[name])).find((p) => p !== null);
  return problem ? stopped(problem) : { apart: once(body.apart), same: once(body.same), problem: null };
}

/** The setting from the file's text; null is no file. */
export function parseRouteSetting(text: string | null): RouteSetting {
  if (text === null) return NO_ROUTE_SETTING;
  try {
    return settingFrom(JSON.parse(text));
  } catch {
    return stopped('isn’t JSON');
  }
}

/** The setting as a server's answer has it. */
export function settingIn(answer: unknown): RouteSetting {
  if (!isObject(answer) || !isObject(answer.setting)) return NO_ROUTE_SETTING;
  const { problem } = answer.setting;
  if (typeof problem === 'string') return { ...NO_ROUTE_SETTING, problem };
  return settingFrom(answer.setting);
}

/**
 * What a person changes with the board: keep a route's addresses apart, have them share edits again, or say that a route
 * the project's code couldn't be read to have is one (`same`).
 */
export interface RouteChange {
  route: string;
  as: 'apart' | 'shared' | 'same';
}

export const isRouteChange = (v: unknown): v is RouteChange =>
  isObject(v) && isRoutePattern(v.route) && (v.as === 'apart' || v.as === 'shared' || v.as === 'same');

/** The list with a route in it once, at its end if it wasn't. */
const withRoute = (list: string[], route: string) => (list.includes(route) ? list : [...list, route]);

/** The lists with a change made, or why it can't be. */
export function changedLists({ apart, same }: RouteLists, { route, as }: RouteChange): RouteLists | string {
  const next = {
    apart: as === 'apart' ? withRoute(apart, route) : apart.filter((r) => r !== route),
    same: as === 'same' ? withRoute(same, route) : same,
  };
  const full = LISTS.some((name) => next[name].length > MAX_ROUTE_ENTRIES);
  return full ? `.canvas/${ROUTES_FILE} holds ${MAX_ROUTE_ENTRIES} routes in each list at most.` : next;
}

/** The plain pages in an answer, whether or not its routes can be used: a route a person named never takes one in. */
const pagesIn = (answer: unknown): string[] =>
  isObject(answer) && Array.isArray(answer.paths) ? answer.paths.filter(isPath) : [];

/**
 * The routes to group by, from the server's answer: those read of the project and those a person has said are one, less
 * what the person keeps apart.
 */
export function knownFrom(answer: unknown): KnownRoutes {
  const { apart, same, problem } = settingIn(answer);
  if (problem) return NONE_READ;
  const read = parseRoutes(answer);
  const unread = isObject(answer) && answer.read === false;
  return {
    paths: same.length > 0 ? pagesIn(answer) : read.paths,
    patterns: [...new Set([...read.patterns, ...same])].sort(moreStaticFirst),
    ...(apart.length > 0 && { apart }),
    ...(unread && { unread }),
  };
}
