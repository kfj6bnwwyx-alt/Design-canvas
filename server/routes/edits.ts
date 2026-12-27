import type http from 'node:http';
import { EDIT_STATUSES, type EditStatus } from '../../src/shared/edit.ts';
import { isObject } from '../../src/shared/guards.ts';
import { BAD_CHOICE, parseRunChoice } from '../../src/shared/runChoice.ts';
import { TRACKED_REVISION } from '../../src/shared/trackedEdits.ts';
import { CANVAS } from '../activity.ts';
import { parseEdits } from '../edits.ts';
import type { EventStream } from '../events.ts';
import { json, readJson, refuse } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { MAX_TRACKED, type TrackedEditsFile } from '../trackedEdits.ts';
import { api, at, type Handler, onBody, type Route } from './route.ts';

/** Keep a list a tab sent, unless it was built on another than the one kept: then the tab merges, and sends again. */
async function keepTracked(body: unknown, tracked: TrackedEditsFile, events: EventStream, res: http.ServerResponse) {
  // A change to the file not yet heard of is seen first, so this save doesn't write over it.
  await tracked.refresh().catch(() => {});
  if (!isObject(body) || !Array.isArray(body.edits)) return json(res, { error: 'expected edits' }, 400);
  const { base, ...list } = body;
  if (tracked.isBehind(base)) return json(res, { conflict: true }, 409);
  return tracked.set(list).then(
    (revision) => {
      events.send('tracked-edits', { revision });
      json(res, { ok: true, revision });
    },
    (err: Error) => json(res, { error: err.message }, 500),
  );
}

/**
 * The edits made on the canvas, as the shell keeps them: `GET`, `PUT` and `DELETE` of `.canvas/tracked-edits.json`.
 * Stored as sent; the shell checks every one it reads back. The list's revision goes with it in a header, and the other
 * tabs are told of each one kept.
 */
function trackedRoute(tracked: TrackedEditsFile, events: EventStream): Handler {
  return (req, res) => {
    if (req.method === 'GET') {
      return tracked
        .refresh()
        .catch(() => {})
        .then(() => {
          res.setHeader(TRACKED_REVISION, tracked.revision());
          json(res, tracked.get());
        });
    }
    if (req.method === 'DELETE')
      return tracked.clear().then(
        () => json(res, { ok: true }),
        (err: Error) => json(res, { error: err.message }, 500),
      );
    if (req.method !== 'PUT') return json(res, { error: 'method not allowed' }, 405);
    return readJson(req, MAX_TRACKED)
      .then((body) => keepTracked(body, tracked, events, res))
      .catch((err: Error) => refuse(res, err));
  };
}

/** The shell's side of the edit store: list, send, record a verification result, and take back what was discarded. */
export function editRoutes({ edits, person, trackedEdits, events }: RouteOptions): Route[] {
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
    // From the shell, verified and failed come from measuring (the canvas), unless the person said so (`said`);
    // anything else is the person.
    const reason = typeof body.reason === 'string' ? body.reason : undefined;
    const result = edits.setStatus(body.id, status, reason, measured && body.said !== true ? CANVAS : person);
    return typeof result === 'string' ? json(res, { error: result }, 404) : list(res);
  });

  return [
    at(api('edits/tracked'), trackedRoute(trackedEdits, events)),
    at(api('edits'), (_req, res) => list(res), 'GET'),
    at(
      api('edits'),
      onBody((body, res) => {
        const run = parseRunChoice(body.run);
        if (!run) return json(res, { error: BAD_CHOICE }, 400);
        edits.send(parseEdits(body), person, run);
        list(res);
      }),
      'POST',
    ),
    at(api('edits/status'), recordStatus, 'POST'),
    at(
      api('edits/withdraw'),
      onBody((body, res) => {
        const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : undefined;
        if (body.unlessTaken) edits.takeBack(ids ?? [], person);
        else edits.remove(ids, person);
        list(res);
      }),
      'POST',
    ),
  ];
}
