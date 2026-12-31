import type http from 'node:http';
import { NEEDS_PAGE_KEY, NO_PAGE_KEY, PAGE_KEY } from '../../src/shared/pageKey.ts';
import { BASE, json } from '../http.ts';
import type { PageKeys } from '../pageKeys.ts';
import type { Route } from './route.ts';

const ASKS = 'gives the key, or hears of one';
const READS = 'only answers with what it read; it is a post so that a browser says which page asks';
const BOARD = 'is what is on the board, in files of the project a run reads anyway, and starts and allows nothing';
const OWN_FILES = 'writes a file of the canvas’s own that a run may write without a yes';
const THREADS = 'marks or moves a thread, and asks nobody to do anything';
const EDITS = 'says how an edit stands; only sending one starts a run, and only a direct swap writes one';

/**
 * The routes that act and need no page's key, each with why a run calling it gains nothing it didn't have. Every other
 * one needs it, a new one nobody has thought of included: whatever answers an approval or a question, starts or stops
 * something, writes source or changes what a run may do. Named by method and path, as `routeName` gives them.
 */
export const KEYLESS: Readonly<Record<string, string>> = {
  'POST page-key': ASKS,
  'POST page-key/leaving': ASKS,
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
  'POST comments/resolve': THREADS,
  'POST comments/move': THREADS,
  'POST comments/delete': THREADS,
  'POST edits/status': EDITS,
  'POST edits/withdraw': EDITS,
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
  json(res, { error: NO_PAGE_KEY }, 403);
  return true;
}
