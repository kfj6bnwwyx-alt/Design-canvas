import type http from 'node:http';
import { EDIT_STATUSES, type EditStatus } from '../../src/shared/edit.ts';
import { CANVAS } from '../activity.ts';
import { parseEdits } from '../edits.ts';
import { json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, onBody, type Route } from './route.ts';

/** The shell's side of the edit store: list, send, record a verification result, and take back what was discarded. */
export function editRoutes({ edits, person }: RouteOptions): Route[] {
  const list = (res: http.ServerResponse) => json(res, edits.list());

  const recordStatus = onBody((body, res) => {
    const status = body.status as EditStatus;
    if (typeof body.id !== 'string' || !EDIT_STATUSES.includes(status)) {
      return json(res, { error: 'need id and status' }, 400);
    }
    const measured = status === 'verified' || status === 'failed';
    // Verification results only land on an edit that's still applied: a resend meanwhile wins.
    const current = edits.get(body.id)?.status;
    if (measured && current && current !== 'applied') {
      return json(res, { error: `edit ${body.id} is ${current}, not applied` }, 409);
    }
    // From the shell, verified and failed come from measuring (the canvas); anything else is the person.
    const reason = typeof body.reason === 'string' ? body.reason : undefined;
    const result = edits.setStatus(body.id, status, reason, measured ? CANVAS : person);
    return typeof result === 'string' ? json(res, { error: result }, 404) : list(res);
  });

  return [
    at(api('edits'), (_req, res) => list(res), 'GET'),
    at(
      api('edits'),
      onBody((body, res) => {
        edits.send(parseEdits(body), person);
        list(res);
      }),
      'POST',
    ),
    at(api('edits/status'), recordStatus, 'POST'),
    at(
      api('edits/withdraw'),
      onBody((body, res) => {
        const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : undefined;
        edits.remove(ids, person);
        list(res);
      }),
      'POST',
    ),
  ];
}
