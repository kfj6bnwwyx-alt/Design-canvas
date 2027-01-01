import type http from 'node:http';
import { NEEDS_PAGE_KEY, PAGE_KEY } from '../../src/shared/pageKey.ts';
import { BASE, json } from '../http.ts';
import type { PageKeys } from '../pageKeys.ts';
import type { Route } from './route.ts';

const ASKS = 'gives the key, or none while a run goes';
const LESS =
  'can only make a run do less, and must work from any page of the canvas at any time, one opened since the run began too';
const REFUSES = `${LESS}; it refuses what waits for a yes and skips no question, which would tell the run to choose for itself`;
const READS = 'only answers with what it read; it is a post so that a browser says which page asks';
const BOARD = 'is what is on the board, in files of the project a run reads anyway, and starts and allows nothing';
const OWN_FILES = 'writes a file of the canvas’s own that a run may write without a yes';
const EDITS = 'says how an edit measured; only sending one starts a run, and only a direct swap writes one';

/**
 * The routes that act and need no page's key, each with why a run calling it gains nothing it didn't have. Every other
 * one needs it, a new one nobody has thought of included: whatever says yes or answers a question, starts something,
 * clears or changes what waits, speaks or settles for the person, writes source or changes what a run may do. Named by
 * method and path, as `routeName` gives them.
 */
export const KEYLESS: Readonly<Record<string, string>> = {
  'POST page-key': ASKS,
  'POST claude/stop': LESS,
  'POST claude/refuse': REFUSES,
  'POST proposal-outcome': BOARD,
  'POST commands/claim': BOARD,
  'POST names': BOARD,
  'POST board': BOARD,
  'any board/saved': BOARD,
  'POST board/merge-sides': BOARD,
  'any fits': BOARD,
  'POST routes/setting': BOARD,
  'any edits/tracked': BOARD,
  'PUT snapshots': BOARD,
  'POST drafts': OWN_FILES,
  'any drafts/*': OWN_FILES,
  'POST docs': OWN_FILES,
  'POST doc-cards/claim': BOARD,
  'POST docs/*/rename': OWN_FILES,
  'any docs/*': OWN_FILES,
  'POST edits/status': EDITS,
  'POST edits/direct/find': READS,
  'POST components/owner': READS,
  'POST components/list': READS,
  'POST components/names': READS,
  'POST components/made': READS,
  'POST components/sheet-way': READS,
  'POST components/sheet': READS,
  'POST components/one': READS,
  'POST components/slots': READS,
};

export const routeName = (r: Pick<Route, 'path' | 'method'>): string =>
  `${r.method ?? 'any'} ${r.path.replace(BASE, '').replace(/^api\//, '')}`;

const needsKey = (route: Route): boolean =>
  route.othersMayAct === undefined && !Object.hasOwn(KEYLESS, routeName(route));

/** Refuse a request that acts on `route` without a page's key, saying so in a way the page can tell; whether it was. */
export function refusedForKey(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  route: Route,
  keys: PageKeys,
): boolean {
  if (!needsKey(route) || keys.holds(req.headers[PAGE_KEY])) return false;
  res.setHeader(NEEDS_PAGE_KEY, '1');
  json(res, { error: keys.refusal }, 403);
  return true;
}
