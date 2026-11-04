import type http from 'node:http';
import { isObject } from '../../src/shared/guards.ts';
import { BASE, fail, type Handler, json, readJson, refuse } from '../http.ts';

export type { Handler };

export interface Route {
  matches: (path: string, url: string, method: string | undefined) => boolean;
  handle: Handler;
}

export const api = (name: string) => `${BASE}api/${name}`;

/** Exactly this path, and optionally this method. Anything else falls through to the next route. */
export const at = (at: string, handle: Handler, method?: string): Route => ({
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
