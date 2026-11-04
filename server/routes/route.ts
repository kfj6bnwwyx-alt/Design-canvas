import type http from 'node:http';
import { BASE, fail, json, readJson, sameOrigin } from '../http.ts';

export type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

export interface Route {
  matches: (path: string, url: string, method: string | undefined) => boolean;
  handle: Handler;
}

export const api = (name: string) => `${BASE}api/${name}`;

/** Exactly this URL, and optionally this method. Anything else falls through to the next route. */
export const at = (url: string, handle: Handler, method?: string): Route => ({
  matches: (_path, full, m) => full === url && (!method || m === method),
  handle,
});

/** Refuses other origins: for anything that changes state or runs something. */
export const guarded =
  (handle: Handler): Handler =>
  (req, res) => {
    if (!sameOrigin(req)) return json(res, { error: 'forbidden' }, 403);
    handle(req, res);
  };

/** Answer with a promise's value as JSON, or a server error. */
export const answer = <T>(res: http.ServerResponse, value: Promise<T>) =>
  value.then(
    (data) => json(res, data),
    (err: Error) => fail(res, err),
  );

/** Answer with what `use` makes of the request's JSON body, or a 400 if it can't be read. */
export const fromBody =
  (use: (body: unknown) => unknown): Handler =>
  (req, res) => {
    readJson(req).then(
      (body) => json(res, use(body)),
      (err: Error) => json(res, { error: err.message }, 400),
    );
  };
