import { DRAFT_BASE, draftSlug } from '../../src/shared/drafts.ts';
import { parseOutcomeReport } from '../../src/shared/outcome.ts';
import type { BoardFile } from '../board.ts';
import type { DraftFiles } from '../drafts.ts';
import { json, readJson } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { answer, api, at, fromBody, type Handler, type Route } from './route.ts';

/** The saved board: `GET`, `POST` and `DELETE` of `.canvas/board.json`. */
function savedBoardRoute(savedBoard: BoardFile): Handler {
  return (req, res) => {
    if (req.method === 'GET') return json(res, savedBoard.get());
    if (req.method === 'DELETE') {
      savedBoard.clear().then(
        () => json(res, { ok: true }),
        (err: Error) => json(res, { error: err.message }, 500),
      );
      return;
    }
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    readJson(req)
      .then((body) => {
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
          return json(res, { error: 'expected a board' }, 400);
        }
        return savedBoard.set(body).then((savedAt) => json(res, { savedAt }));
      })
      .catch((err: Error) => json(res, { error: err.message }, 400));
  };
}

/** One draft's text: `GET` it, or `PUT` a change made on the canvas. Only a draft that exists can be written. */
function draftRoute(drafts: DraftFiles): Handler {
  return (req, res) => {
    const slug = draftSlug(`${DRAFT_BASE}${(req.url ?? '').slice(api('drafts/').length)}`);
    if (!slug) return json(res, { error: 'not found' }, 404);
    drafts
      .read(slug)
      .then(async (html) => {
        if (html === null) return json(res, { error: 'not found' }, 404);
        if (req.method === 'GET') return json(res, { html });
        if (req.method !== 'PUT') return json(res, { error: 'method not allowed' }, 405);
        const body = (await readJson(req)) as { html?: unknown } | null;
        if (typeof body?.html !== 'string' || !body.html) return json(res, { error: 'need html' }, 400);
        await drafts.write(slug, body.html);
        json(res, { ok: true });
      })
      .catch((err: Error) => json(res, { error: err.message }, 400));
  };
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
