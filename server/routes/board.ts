import type { IncomingMessage } from 'node:http';
import { DRAFT_BASE, draftSlug, MAX_DRAFT } from '../../src/shared/drafts.ts';
import { isObject } from '../../src/shared/guards.ts';
import { parseOutcomeReport } from '../../src/shared/outcome.ts';
import type { BoardFile } from '../board.ts';
import type { DraftFiles } from '../drafts.ts';
import { BadRequest, json, readJson, refuse } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { answer, api, at, fromBody, type Handler, type Route } from './route.ts';

/** A whole draft as JSON: every quote and line in it can take two bytes. */
const MAX_DRAFT_BODY = MAX_DRAFT * 2 + 1000;

/** The saved board: `GET`, `POST` and `DELETE` of `.canvas/board.json`. */
function savedBoardRoute(savedBoard: BoardFile): Handler {
  return (req, res) => {
    if (req.method === 'GET') return json(res, savedBoard.get());
    if (req.method === 'DELETE') {
      return savedBoard.clear().then(
        () => json(res, { ok: true }),
        (err: Error) => json(res, { error: err.message }, 500),
      );
    }
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    return readJson(req)
      .then((body) => {
        if (!isObject(body)) return json(res, { error: 'expected a board' }, 400);
        return savedBoard.set(body).then((savedAt) => json(res, { savedAt }));
      })
      .catch((err: Error) => refuse(res, err));
  };
}

/** One draft's text: `GET` it, or `PUT` a change made on the canvas. Only a draft that exists can be written. */
function draftRoute(drafts: DraftFiles): Handler {
  return (req, res) => {
    const slug = draftSlug(`${DRAFT_BASE}${(req.url ?? '').slice(api('drafts/').length)}`);
    if (!slug) return json(res, { error: 'not found' }, 404);
    return drafts
      .read(slug)
      .then(async (html) => {
        if (html === null) return json(res, { error: 'not found' }, 404);
        if (req.method === 'GET') return json(res, { html });
        if (req.method !== 'PUT') return json(res, { error: 'method not allowed' }, 405);
        await drafts.write(slug, await draftFromBody(req));
        json(res, { ok: true });
      })
      .catch((err: Error) => refuse(res, err));
  };
}

async function draftFromBody(req: IncomingMessage): Promise<string> {
  const body = (await readJson(req, MAX_DRAFT_BODY)) as { html?: unknown } | null;
  if (typeof body?.html !== 'string' || !body.html) throw new BadRequest('need html', 400);
  if (body.html.length > MAX_DRAFT) throw new BadRequest('That draft is too large to save.', 413);
  return body.html;
}

/** What the shell reports about its board, the board as saved, and draft screens. */
export function boardRoutes(o: RouteOptions): Route[] {
  return [
    at(
      api('proposal-outcome'),
      fromBody((body) => {
        const report = parseOutcomeReport(body);
        return { heard: !!report && o.claude.outcomes.report(report) };
      }),
      'POST',
    ),
    at(
      api('names'),
      fromBody((body) => ({ count: o.claude.reportNames(body) })),
      'POST',
    ),
    at(
      api('board'),
      fromBody((body) => {
        const { notes, lines } = o.claude.reportBoard(body);
        return { notes: notes.length, lines: lines.length };
      }),
      'POST',
    ),
    at(api('agent'), (_req, res) => json(res, o.claude.status())),
    at(api('board/saved'), savedBoardRoute(o.savedBoard)),
    at(api('drafts'), (_req, res) => answer(res, o.drafts.createBlank()), 'POST'),
    { matches: (path) => path.startsWith(api('drafts/')), handle: draftRoute(o.drafts) },
  ];
}
