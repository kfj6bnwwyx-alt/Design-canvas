import type http from 'node:http';
import { isObject } from '../../src/shared/guards.ts';
import { BASE, fail, fromOwnPage, type Handler, json, readJson, refuse } from '../http.ts';

export type { Handler };

export interface Route {
  /** What it answers, for the list of them all in server/origins.test.ts: `*` stands for a name, and no method for any. */
  path: string;
  method?: string;
  matches: (path: string, url: string, method: string | undefined) => boolean;
  handle: Handler;
  /**
   * Why something other than the canvas's own page may act here, for the few that have callers of their own and check
   * them themselves. Any other route acts for the canvas's own page alone (`mayAct`), without having to ask.
   */
  othersMayAct?: string;
}

/** Whether a request can change or start something. `GET` and `HEAD` only read, so a route never acts on one. */
export const acts = (req: http.IncomingMessage): boolean => req.method !== 'GET' && req.method !== 'HEAD';

/**
 * Whether a request may do what it asks: one that acts comes from the canvas's own page, unless its route says who
 * else has a proof of its own. Another program on this machine sends no Origin, and mustn't start a run or a script.
 */
export const mayAct = (req: http.IncomingMessage, route: Route | undefined): boolean =>
  !acts(req) || fromOwnPage(req) || route?.othersMayAct !== undefined;

export const api = (name: string) => `${BASE}api/${name}`;

/** Exactly this path, and optionally this method. Anything else falls through to the next route. */
export const at = (at: string, handle: Handler, method?: string): Route => ({
  path: at,
  method,
  matches: (path, _url, m) => path === at && (!method || m === method),
  handle,
});

/** Answer with a promise's value as JSON, or a server error. */
export const answer = <T>(res: http.ServerResponse, value: Promise<T>) =>
  value.then(
    (data) => json(res, data),
    (err: Error) => fail(res, err),
  );

/** Answer with what `use` makes of the request's JSON body, or a 400 if it can't be read. */
export const fromBody =
  (use: (body: unknown) => unknown): Handler =>
  (req, res) =>
    readJson(req)
      .then((body) => json(res, use(body)))
      .catch((err: Error) => refuse(res, err));

/** A handler for a request's JSON body, which is an object or nothing. A body that can't be read gets a 400 or 413. */
export const onBody =
  (use: (body: Record<string, unknown>, res: http.ServerResponse) => unknown): Handler =>
  (req, res) =>
    readJson(req)
      .then((body) => use(isObject(body) ? body : {}, res))
      .catch((err: Error) => refuse(res, err));
