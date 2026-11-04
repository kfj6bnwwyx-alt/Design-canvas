import { fail, json } from '../http.ts';
import type { RouteOptions } from '../routes.ts';
import { answer, api, at, guarded, type Route } from './route.ts';

/** The project's dev server: whether it's up, and starting it. */
export function appRoutes(o: RouteOptions): Route[] {
  return [
    at(
      api('app'),
      guarded((_req, res) => answer(res, o.devServer.status())),
    ),
    at(
      api('app/start'),
      guarded((_req, res) => {
        o.devServer.start().then(
          (started) => json(res, { started }, started ? 200 : 409),
          (err: Error) => fail(res, err),
        );
      }),
      'POST',
    ),
  ];
}

/** What the canvas has read about the project, and what's happened in it. */
export function projectRoutes(o: RouteOptions): Route[] {
  return [
    {
      matches: (path) => path === api('activity'),
      handle: (req, res) => {
        const q = new URL(req.url ?? '', 'http://x').searchParams;
        json(res, o.activity.recent(Math.min(Number(q.get('limit')) || 100, 500), q.get('page') ?? undefined));
      },
    },
    at(api('context'), (_req, res) => answer(res, o.context())),
    // Read fresh each time: installing Tailwind or editing @theme shows up on the next load.
    at(api('project'), (_req, res) => answer(res, o.project())),
  ];
}
