import { NO_PAGE_KEY } from '../../src/shared/pageKey.ts';
import { json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, onBody, type Route } from './route.ts';

/** Giving the canvas's own page the key it acts with (server/pageKeys.ts), and hearing that it's about to load again. */
export function pageKeyRoutes({ pageKeys }: Pick<RouteOptions, 'pageKeys'>): Route[] {
  const give = onBody(({ pass }, res) => {
    const grant = pageKeys.give(pass);
    json(res, grant ?? { error: NO_PAGE_KEY }, grant ? 200 : 403);
  });
  const leaving = onBody(({ pass }, res) => {
    pageKeys.leaving(pass);
    json(res, { ok: true });
  });
  return [at(api('page-key'), give, 'POST'), at(api('page-key/leaving'), leaving, 'POST')];
}
