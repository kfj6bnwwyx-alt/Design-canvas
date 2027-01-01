import type http from 'node:http';
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../../src/shared/pageKey.ts';
import { BASE, json } from '../http.ts';
import type { PageKeys } from '../pageKeys.ts';
import { acts, type Route } from './route.ts';

const ASKS = 'gives the key, or none while a run goes';
const LESS =
  'can only make a run do less, and must work from any page of the canvas at any time, one opened since the run began too';
const REFUSES = `${LESS}; it refuses what waits for a yes and skips no question, which would tell the run to choose for itself`;
const BOARD =
  'is what is on the board, in files of the project a run reads anyway, starts and allows nothing, and answers nothing of what was there';
const OWN_FILES =
  'writes a file of the canvas’s own that a run may write without a yes, and answers nothing of what was there';

/**
 * The routes that act and need no page's key, each with why a run calling it gains nothing it didn't have. Every other
 * one needs it, a new one nobody has thought of included: whatever says yes or answers a question, starts something,
 * clears or changes what waits, speaks or settles for the person, writes source, changes what a run may do, or answers
 * with anything of the project's or the canvas's. Named by method and path, as `routeName` gives them.
 */
export const KEYLESS: Readonly<Record<string, string>> = {
  'POST page-key': ASKS,
  'POST claude/stop': LESS,
  'POST claude/refuse': REFUSES,
  'POST names': BOARD,
  'POST board': BOARD,
  'POST board/merge-sides': BOARD,
  'any fits': BOARD,
  'any edits/tracked': BOARD,
  'PUT snapshots': BOARD,
  'POST drafts': OWN_FILES,
  'any drafts/*': OWN_FILES,
  'POST doc-cards/claim': BOARD,
};

/**
 * The routes that answer a `GET` with no page's key, each with why. Every other one needs it, a new one included: a
 * `GET` carries no Origin, so without the key nothing tells the canvas's page from any program on this machine.
 */
export const KEYLESS_READS: Readonly<Record<string, string>> = {
  'any config':
    'is how another canvas tells that one is open here, and for which project; with no key it says only that (server/canvas.ts)',
  'GET project-image':
    'is loaded by an `<img>`, which sends no header; an image file of the project, which any program here can read',
};

export const routeName = (r: Pick<Route, 'path' | 'method'>): string =>
  `${r.method ?? 'any'} ${r.path.replace(BASE, '').replace(/^api\//, '')}`;

const needsKey = (req: http.IncomingMessage, route: Route): boolean =>
  route.othersMayAct === undefined && !Object.hasOwn(acts(req) ? KEYLESS : KEYLESS_READS, routeName(route));

/** A read that shows a key shows a good one, whatever it reads: a page whose key is old asks for another, not less. */
const showsOldKey = (req: http.IncomingMessage, keys: PageKeys): boolean =>
  !acts(req) && req.headers[PAGE_KEY] !== undefined && !keys.holds(req.headers[PAGE_KEY]);

/** Refuse a request on `route` that needs a page's key and has none, saying so in a way the page can tell; whether it was. */
export function refusedForKey(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  route: Route,
  keys: PageKeys,
): boolean {
  const refused = needsKey(req, route) ? !keys.holds(req.headers[PAGE_KEY]) : showsOldKey(req, keys);
  if (!refused) return false;
  res.setHeader(NEEDS_PAGE_KEY, '1');
  json(res, { error: keys.refusal }, 403);
  return true;
}
