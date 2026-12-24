import type http from 'node:http';
import type { DirectPutBack, DirectWrite } from '../../src/shared/directSwap.ts';
import type { Edit } from '../../src/shared/edit.ts';
import { DirectSwaps } from '../direct/directSwaps.ts';
import { findSwap } from '../direct/findSwap.ts';
import { parseEdits } from '../edits.ts';
import { fail, fromOwnPage, json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { answer, api, at, type Handler, onBody, type Route } from './route.ts';

/** Only for the canvas's own page: it answers with the names of the project's files, and changes them. */
const ownPageOnly =
  (handle: Handler): Handler =>
  (req, res) =>
    fromOwnPage(req) ? handle(req, res) : json(res, { error: 'forbidden' }, 403);

/** A handler for one edit, checked as one that is sent is. */
const onEdit = (use: (edit: Edit, res: http.ServerResponse) => unknown): Handler =>
  onBody((body, res) => {
    const [edit] = parseEdits({ edits: [body.edit] });
    return edit ? use(edit, res) : json(res, { error: 'need an edit' }, 400);
  });

/** Answer what was done, or a conflict that says why nothing was. */
const done = (res: http.ServerResponse, act: Promise<DirectWrite | DirectPutBack>) =>
  act.then(
    (said) => json(res, said, 'refused' in said ? 409 : 200),
    (err: Error) => fail(res, err),
  );

/**
 * Direct class swaps (SPEC.md section 6b): where one would be written, writing it, and putting that back. Not there at
 * all unless this canvas has them (`directSwapsOn` in canvas.ts). What is written, and where, is worked out here from
 * the edit and the source: a request can't name a file or give a text.
 */
export function directRoutes({ direct, root, edits, runs }: RouteOptions): Route[] {
  if (!direct) return [];
  const swaps = new DirectSwaps({ root, edits, isWorking: () => runs.isWorking() });
  const putBack = onBody((body, res) =>
    typeof body.id === 'string' ? done(res, swaps.putBack(body.id)) : json(res, { error: 'need an id' }, 400),
  );
  const find = onEdit((edit, res) => answer(res, findSwap(root, edit)));
  const write = onEdit((edit, res) => done(res, swaps.write(edit)));
  return [
    at(api('edits/direct/find'), ownPageOnly(find), 'POST'),
    at(api('edits/direct'), ownPageOnly(write), 'POST'),
    at(api('edits/direct/put-back'), ownPageOnly(putBack), 'POST'),
  ];
}
