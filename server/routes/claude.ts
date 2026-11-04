import { parseAskRequest } from '../../src/shared/claude.ts';
import { json, readJson } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, fromBody, guarded, type Handler, type Route } from './route.ts';

/** Claude working from the board: what it's doing, asking it for something, answering it, and stopping it. */
export function claudeRoutes({ runs }: RouteOptions): Route[] {
  const ask: Handler = (req, res) => {
    readJson(req).then(
      (body) => {
        const request = parseAskRequest(body);
        if (!request) return json(res, { error: 'need a prompt' }, 400);
        const why = runs.ask(request);
        json(res, why ? { error: why } : runs.state(), why ? 409 : 200);
      },
      (err: Error) => json(res, { error: err.message }, 400),
    );
  };
  const approve = fromBody((body) => {
    const { id, allow } = (body ?? {}) as { id?: unknown; allow?: unknown };
    return { answered: typeof id === 'string' && runs.approvals.answer(id, allow === true) };
  });
  const doing = (act: () => void): Handler =>
    guarded((_req, res) => {
      act();
      json(res, runs.state());
    });
  return [
    at(api('claude'), (_req, res) => json(res, runs.state()), 'GET'),
    at(api('claude/ask'), guarded(ask), 'POST'),
    at(api('claude/approve'), guarded(approve), 'POST'),
    at(
      api('claude/stop'),
      doing(() => runs.stop()),
      'POST',
    ),
    at(
      api('claude/clear'),
      doing(() => runs.clear()),
      'POST',
    ),
  ];
}
