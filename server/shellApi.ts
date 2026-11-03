import type http from 'node:http';
import type { Actor } from '../src/shared/activity.ts';
import { parseAnchor, type Thread } from '../src/shared/comment.ts';
import { EDIT_STATUSES, type EditStatus } from '../src/shared/edit.ts';
import { CANVAS } from './activity.ts';
import type { CommentStore } from './comments.ts';
import { type EditStore, parseEdits } from './edits.ts';
import { BASE, json, localHost, readJson, sameOrigin } from './http.ts';

/**
 * The shell's side of the edit store: `GET /api/edits` lists, `POST` sends,
 * `POST /api/edits/status` records a verification result, and
 * `POST /api/edits/withdraw` takes back discarded edits.
 */
export function editsApi(store: EditStore, person: Actor) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const route = (req.url ?? '').slice(`${BASE}api/edits`.length).split('?')[0];
    if (req.method === 'GET' && route === '') return json(res, store.list());
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (route === '') {
      store.send(parseEdits(body), person);
    } else if (route === '/status') {
      const status = body?.status as EditStatus;
      if (typeof body?.id !== 'string' || !EDIT_STATUSES.includes(status)) throw new Error('need id and status');
      // Verification results only land on an edit that's still applied: a resend meanwhile wins.
      const current = store.get(body.id)?.status;
      if ((status === 'verified' || status === 'failed') && current && current !== 'applied') {
        return json(res, { error: `edit ${body.id} is ${current}, not applied` }, 409);
      }
      // From the shell, verified/failed come from measuring (the canvas); anything else is the person.
      const who = status === 'verified' || status === 'failed' ? CANVAS : person;
      const result = store.setStatus(body.id, status, typeof body.reason === 'string' ? body.reason : undefined, who);
      if (typeof result === 'string') return json(res, { error: result }, 404);
    } else if (route === '/withdraw') {
      const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : undefined;
      store.remove(ids, person);
    } else {
      return json(res, { error: 'not found' }, 404);
    }
    json(res, store.list());
  };
}

/**
 * The shell's side of the comment store: `GET /api/comments` lists threads;
 * `POST` starts one, and `/reply`, `/resolve`, `/move`, `/delete` and `/ask` (hand it to
 * Claude, or `asking: false` to take it back) change one. Each
 * answers with every thread and the store's revision, plus the one it touched.
 */
export function commentsApi(store: CommentStore, person: Actor) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const route = (req.url ?? '').slice(`${BASE}api/comments`.length).split('?')[0];
    const answer = (extra: object = {}) => json(res, { threads: store.list(), rev: store.revision(), ...extra });
    if (req.method === 'GET' && route === '') return answer();
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const body = (await readJson(req)) as Record<string, unknown> | null;
    const id = typeof body?.id === 'string' ? body.id : '';
    let result: Thread | string;
    if (route === '') {
      const anchor = parseAnchor(body?.anchor);
      if (!anchor) return json(res, { error: 'need an anchor' }, 400);
      const breakpoint = typeof body?.breakpoint === 'string' ? body.breakpoint : undefined;
      result = await store.create({ anchor, breakpoint, body: body?.body }, person);
    } else if (route === '/reply') {
      result = await store.reply(id, body?.body, person);
    } else if (route === '/resolve') {
      result = await store.setResolved(id, body?.resolved !== false, person);
    } else if (route === '/move') {
      const anchor = parseAnchor(body?.anchor);
      if (!anchor) return json(res, { error: 'need an anchor' }, 400);
      const breakpoint = typeof body?.breakpoint === 'string' ? body.breakpoint : undefined;
      result = await store.move(id, anchor, breakpoint, person);
    } else if (route === '/delete') {
      result = await store.remove(id, person);
    } else if (route === '/ask') {
      result = await store.ask(id, body?.asking !== false, person);
    } else {
      return json(res, { error: 'not found' }, 404);
    }
    if (typeof result === 'string') {
      const status = result === store.trouble() ? 409 : store.get(id) || route === '' ? 400 : 404;
      return json(res, { error: result }, status);
    }
    answer({ thread: result });
  };
}
