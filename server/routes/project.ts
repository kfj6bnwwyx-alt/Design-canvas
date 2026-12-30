import { isRouteChange } from '../../src/shared/routeSetting.ts';
import { isTokenName } from '../../src/shared/tokens.ts';
import { BadRequest, fail, json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { answer, api, at, onBody, type Route } from './route.ts';

/** The project's dev server: whether it's up, and starting it. */
export function appRoutes(o: RouteOptions): Route[] {
  return [
    at(api('app'), (_req, res) => answer(res, o.devServer.status())),
    at(
      api('app/start'),
      (_req, res) =>
        o.devServer.start().then(
          (started) => json(res, { started }, started ? 200 : 409),
          (err: Error) => fail(res, err),
        ),
      'POST',
    ),
  ];
}

/** What the canvas has read about the project, and what's happened in it. */
export function projectRoutes(o: RouteOptions): Route[] {
  return [
    at(api('activity'), (req, res) => {
      const q = new URL(req.url ?? '', 'http://x').searchParams;
      json(res, o.activity.recent(Math.min(Number(q.get('limit')) || 100, 500), q.get('page') ?? undefined));
    }),
    at(api('context'), (_req, res) => answer(res, o.context())),
    // Asked as a token the canvas had Claude add is checked: what the stylesheets say now, not the cached context.
    at(
      api('tokens/declared'),
      (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name');
        if (!isTokenName(name)) return json(res, { error: 'need a token name' }, 400);
        return answer(
          res,
          o.declared(name).then((declared) => ({ declared })),
        );
      },
      'GET',
    ),
    // Read fresh each time: installing Tailwind or editing @theme shows up on the next load.
    at(api('project'), (_req, res) => answer(res, o.project())),
    // Asked when someone opens Add pages, so a new route file or sitemap entry shows the next time.
    at(api('pages'), (_req, res) =>
      answer(
        res,
        o.pages().then((pages) => ({ pages })),
      ),
    ),
    // A Storybook target's stories, read fresh each time, so one just written is there.
    at(api('stories'), (_req, res) =>
      answer(
        res,
        o.stories().then((stories) => ({ stories })),
      ),
    ),
    // Asked as the board opens and again as the code changes: which addresses are one param route, so one page for edits.
    at(api('routes'), (_req, res) => answer(res, o.routes())),
    // The switch on a screen's Route line: kept in the project's `.canvas/routes.json`.
    at(
      api('routes/setting'),
      onBody(async (body, res) => {
        if (!isRouteChange(body)) throw new BadRequest('need a route, and whether it is apart or shared');
        json(res, { setting: await o.routeSetting.change(body) });
      }),
      'POST',
    ),
  ];
}
