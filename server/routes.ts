import type http from 'node:http';
import type { Connect } from 'vite';
import { parseAskRequest } from '../src/shared/claude.ts';
import type { ProjectContext } from '../src/shared/context.ts';
import { DRAFT_BASE, draftSlug } from '../src/shared/drafts.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import type { ActivityLog } from './activity.ts';
import type { BoardFile } from './board.ts';
import type { ClaudeRuns } from './claude/runs.ts';
import type { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import type { DevServer } from './devServer.ts';
import type { DraftFiles } from './drafts.ts';
import type { EventStream } from './events.ts';
import { BASE, fail, json, localHost, readJson, sameOrigin } from './http.ts';
import { MCP_PATH } from './mcp.ts';

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;

interface Route {
  matches: (path: string, url: string, method: string | undefined) => boolean;
  handle: Handler;
}

export interface RouteOptions {
  config: () => unknown;
  events: EventStream;
  claude: ClaudeOnCanvas;
  runs: ClaudeRuns;
  devServer: DevServer;
  savedBoard: BoardFile;
  drafts: DraftFiles;
  activity: ActivityLog;
  context: () => Promise<ProjectContext>;
  project: () => Promise<ProjectInfo>;
  mcp: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
  comments: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
  edits: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
  shell: Connect.NextHandleFunction;
}

const api = (name: string) => `${BASE}api/${name}`;

/** Exactly this URL, and optionally this method. Anything else falls through to the next route. */
const at = (url: string, handle: Handler, method?: string): Route => ({
  matches: (_path, full, m) => full === url && (!method || m === method),
  handle,
});

/** Refuses other origins: for anything that changes state or runs something. */
const guarded =
  (handle: Handler): Handler =>
  (req, res) => {
    if (!sameOrigin(req)) return json(res, { error: 'forbidden' }, 403);
    handle(req, res);
  };

/** Answer with a promise's value as JSON, or a server error. */
const answer = <T>(res: http.ServerResponse, value: Promise<T>) =>
  value.then(
    (data) => json(res, data),
    (err: Error) => fail(res, err),
  );

/** Answer with what `use` makes of the request's JSON body, or a 400 if it can't be read. */
const fromBody =
  (use: (body: unknown) => unknown): Handler =>
  (req, res) => {
    readJson(req).then(
      (body) => json(res, use(body)),
      (err: Error) => json(res, { error: err.message }, 400),
    );
  };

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

/** Claude working from the board: what it's doing, asking it for something, answering it, and stopping it. */
function claudeRoutes({ runs }: RouteOptions): Route[] {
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

function appRoutes(o: RouteOptions): Route[] {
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

function boardRoutes(o: RouteOptions): Route[] {
  return [
    at(api('names'), guarded(fromBody((body) => ({ count: o.claude.reportNames(body) }))), 'POST'),
    at(
      api('board'),
      guarded(
        fromBody((body) => {
          const { notes, lines } = o.claude.reportBoard(body);
          return { notes: notes.length, lines: lines.length };
        }),
      ),
      'POST',
    ),
    at(api('agent'), (_req, res) => json(res, o.claude.status())),
    at(api('board/saved'), guarded(savedBoardRoute(o.savedBoard))),
    at(
      api('drafts'),
      guarded((_req, res) => answer(res, o.drafts.createBlank())),
      'POST',
    ),
    { matches: (path) => path.startsWith(api('drafts/')), handle: guarded(draftRoute(o.drafts)) },
  ];
}

function projectRoutes(o: RouteOptions): Route[] {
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

function storeRoutes(o: RouteOptions): Route[] {
  return [
    {
      matches: (path) => path === MCP_PATH,
      handle: (req, res) => o.mcp(req, res).catch((err: Error) => fail(res, err)),
    },
    {
      matches: (path) => path.startsWith(api('comments')),
      handle: (req, res) => o.comments(req, res).catch((err: Error) => json(res, { error: err.message }, 400)),
    },
    {
      matches: (_path, url) => url.startsWith(api('edits')),
      handle: (req, res) => o.edits(req, res).catch((err: Error) => json(res, { error: err.message }, 400)),
    },
  ];
}

/** The canvas's port: its API, events and MCP, and the shell UI for anything else under BASE. */
export function canvasRoutes(o: RouteOptions): Handler {
  const routes = [
    at(api('config'), (_req, res) => json(res, o.config())),
    at(api('events'), (req, res) => o.events.subscribe(req, res)),
    ...appRoutes(o),
    ...claudeRoutes(o),
    ...boardRoutes(o),
    ...projectRoutes(o),
    ...storeRoutes(o),
  ];
  return (req, res) => {
    // A rebound hostname could read what's here as well as change it: the conversation, the comments, the source's names.
    if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const url = req.url ?? '/';
    if (url === '/__canvas' || !url.startsWith(BASE)) {
      // The app lives on its own port; anything else here goes to the canvas.
      res.writeHead(302, { location: BASE }).end();
      return;
    }
    const path = url.split('?')[0];
    const route = routes.find((r) => r.matches(path, url, req.method));
    if (route) route.handle(req, res);
    else o.shell(req, res, () => res.writeHead(404).end());
  };
}
