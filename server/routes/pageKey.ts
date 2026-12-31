import { json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, onBody, type Route } from './route.ts';

/** Giving the canvas's own page the key it acts with (server/pageKeys.ts), or saying that the one it kept is still good. */
export function pageKeyRoutes({ pageKeys }: Pick<RouteOptions, 'pageKeys'>): Route[] {
  const give = onBody((body, res) => {
    const key = pageKeys.give(body);
    json(res, key === null ? { error: pageKeys.refusal } : { key }, key === null ? 403 : 200);
  });
  return [at(api('page-key'), give, 'POST')];
}
