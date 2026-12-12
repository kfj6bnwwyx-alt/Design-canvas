import { parseAskRequest } from '../../src/shared/claude.ts';
import type { Approvals } from '../claude/approvals.ts';
import { fromOwnPage, json, readJson, refuse } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { api, at, fromBody, type Handler, type Route } from './route.ts';

/** Claude working from the board: what it's doing, asking it for something, answering it, and stopping it. */
/** Only a plain `true` is a yes, for something that runs on someone's machine. */
export function answerFrom(approvals: Pick<Approvals, 'answer'>, body: unknown): { answered: boolean } {
  const { id, allow, forRun } = (body ?? {}) as { id?: unknown; allow?: unknown; forRun?: unknown };
  return {
    answered: typeof id === 'string' && approvals.answer(id, allow === true, allow === true && forRun === true),
  };
}

export function claudeRoutes({ runs }: RouteOptions): Route[] {
  const ask: Handler = (req, res) =>
    readJson(req)
      .then((body) => {
        const request = parseAskRequest(body);
        if (!request) return json(res, { error: 'need a prompt' }, 400);
        const why = runs.ask(request);
        json(res, why ? { error: why } : runs.state(), why ? 409 : 200);
      })
      .catch((err: Error) => refuse(res, err));
  const answerApproval = fromBody((body) => answerFrom(runs.approvals, body));
  // Like a yes, this is the person's to say: it decides what runs on their machine next.
  const choose: Handler = (req, res) => {
    if (!fromOwnPage(req)) return json(res, { error: 'forbidden' }, 403);
    return readJson(req)
      .then(async (body) => {
        const { id } = (body ?? {}) as { id?: unknown };
        const why = await runs.choose(typeof id === 'string' ? id : '');
        json(res, why ? { error: why } : runs.state(), why ? 409 : 200);
      })
      .catch((err: Error) => refuse(res, err));
  };
  // Only what's on the canvas's page can say yes for the person, not a command that found the port.
  const approve: Handler = (req, res) =>
    fromOwnPage(req) ? answerApproval(req, res) : json(res, { error: 'forbidden' }, 403);
  const doing =
    (act: () => void): Handler =>
    (_req, res) => {
      act();
      json(res, runs.state());
    };
  return [
    at(api('claude'), (_req, res) => json(res, runs.state()), 'GET'),
    at(api('claude/ask'), ask, 'POST'),
    at(api('claude/approve'), approve, 'POST'),
    at(api('claude/agent'), choose, 'POST'),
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
