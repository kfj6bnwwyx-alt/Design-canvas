import { isEdit } from '../../src/shared/editParse.ts';
import { findSwap } from '../direct/findSwap.ts';
import { fromOwnPage, json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { answer, api, at, onBody, type Route } from './route.ts';

/**
 * Direct class swaps (SPEC.md section 6b): where one would be written. Only for the canvas's own page, since the answer
 * names a file of the project, and not there at all unless this canvas has them (`directSwapsOn` in canvas.ts). It
 * reads only: no route writes to a project's source.
 */
export function directRoutes({ direct, root }: RouteOptions): Route[] {
  if (!direct) return [];
  const find = onBody((body, res) =>
    isEdit(body.edit) ? answer(res, findSwap(root, body.edit)) : json(res, { error: 'need an edit' }, 400),
  );
  return [
    at(
      api('edits/direct/find'),
      (req, res) => (fromOwnPage(req) ? find(req, res) : json(res, { error: 'forbidden' }, 403)),
      'POST',
    ),
  ];
}
