// What the person has said of the project's param routes (SPEC.md, section 1b), kept in `.canvas/routes.json`:
// `{ "apart": ["/orders/:id"], "same": [] }`. A route in `apart` has every address as a page of its own for edits. The
// file comes with a clone, so it's read as untrusted; all it decides is which screens share previews and edits. One that
// can't be read whole is a problem, never an empty one: nothing is grouped until it's put right, since a route meant to
// be kept apart would be joined.

import { isObject } from './guards.ts';
import { isRoutePattern, type KnownRoutes, NONE_READ, parseRoutes } from './routePatterns.ts';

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

/** What a person changes with the board: keep a route's addresses apart, or have them share edits again. */
export interface RouteChange {
  route: string;
  as: 'apart' | 'shared';
}

export const isRouteChange = (v: unknown): v is RouteChange =>
  isObject(v) && isRoutePattern(v.route) && (v.as === 'apart' || v.as === 'shared');

/** The lists with a change made, or why it can't be. */
export function changedLists({ apart, same }: RouteLists, { route, as }: RouteChange): RouteLists | string {
  const others = apart.filter((r) => r !== route);
  if (as === 'shared') return { apart: others, same };
  if (others.length >= MAX_ROUTE_ENTRIES) return `.canvas/${ROUTES_FILE} holds ${MAX_ROUTE_ENTRIES} routes at most.`;
  return { apart: [...others, route], same };
}

/** The routes to group by, from the server's answer: those read of the project, less what the person keeps apart. */
export function knownFrom(answer: unknown): KnownRoutes {
  const { apart, problem } = settingIn(answer);
  if (problem) return NONE_READ;
  return { ...parseRoutes(answer), ...(apart.length > 0 && { apart }) };
}
