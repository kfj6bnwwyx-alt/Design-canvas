import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Connect } from 'vite';
import type { Actor } from '../src/shared/activity.ts';
import { type AgentStatus, parseAgentStatus } from '../src/shared/agentStatus.ts';
import { type BoardNotes, parseBoardNotes } from '../src/shared/boardNotes.ts';
import { parseAnchor, type Thread } from '../src/shared/comment.ts';
import type { ProjectContext } from '../src/shared/context.ts';
import { deviceByName } from '../src/shared/devices.ts';
import { EDIT_STATUSES, type EditStatus } from '../src/shared/edit.ts';
import { type NamedThing, parseNames, resolveName } from '../src/shared/names.ts';
import type { Proposal, ScreenRequest } from '../src/shared/proposal.ts';
import type { Suggestion } from '../src/shared/suggestion.ts';
import { ActivityLog, CANVAS, localPerson } from './activity.ts';
import { BoardFile } from './board.ts';
import { CommentStore } from './comments.ts';
import { buildContext } from './context.ts';
import { detectProject } from './detect.ts';
import { DevServer } from './devServer.ts';
import { EditStore, parseEdits, threadVerified } from './edits.ts';
import { json, localHost, readJson, sameOrigin } from './http.ts';
import { INSPECTOR_PATH } from './inject.ts';
import { MCP_PATH, mcpHandler } from './mcp.ts';
import { TargetProxy } from './proxy.ts';
import type { BlockedRequest } from './safe.ts';
import { takeScreenshot } from './screenshot.ts';

export const BASE = '/__canvas/';

/** What the shell's saved board holds (`MAX_FRAMES` in src/shell/board.ts). */
const MAX_SCREENS = 50;

/** Claude's status fades after this long with no activity from it. */
const STATUS_FADE = 60_000;

export interface CanvasOptions {
  target: string;
  /** The canvas's port: the shell, its API, events and MCP. */
  port: number;
  /**
   * The proxied app's port, a separate origin so the app's scripts can't reach
   * the canvas. Defaults to `port + 1` (and to a free port when `port` is 0).
   */
  appPort?: number;
  /** Serve the shell through Vite (with HMR) and rebuild the inspector per request. */
  dev: boolean;
  /** Refuse the app's writes (safe mode), except under these path prefixes. */
  safe?: { allow: string[] };
  /** Called for each request safe mode refuses, besides telling the shell. */
  onBlocked?: (blocked: BlockedRequest) => void;
  /** The target project's source folder, read for framework detection. */
  project: string;
}

/** What the shell learns from `/__canvas/api/config`. */
export interface CanvasConfig {
  target: string;
  /** Where the proxied app is served: same host as the shell, this port. */
  appPort: number;
  safe: boolean;
  allow: string[];
  /** Your name in comments and the activity log (the project's git user name). */
  person: string;
}

// In dev this file runs from server/, built it runs from dist/server/.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = (await exists(path.join(HERE, '../package.json')))
  ? path.resolve(HERE, '..')
  : path.resolve(HERE, '../..');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** The canvas's server; `app` is the proxied app's, closed with it. */
export interface CanvasServer extends http.Server {
  app: http.Server;
}

/** Shell responses can't be framed: the app (or any page) can't embed the canvas to steer clicks. */
const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

/**
 * Two servers, two origins. The canvas's (`port`) serves the shell UI, its
 * API, events and MCP. The app's (`appPort`) serves the target app through the
 * proxy, plus the inspector script it injects, and nothing else of the canvas:
 * the app's own scripts run on that origin, so they can't read the canvas's
 * window or storage, and the canvas's API refuses their cross-origin requests.
 */
export async function startCanvas(opts: CanvasOptions): Promise<CanvasServer> {
  const events = new EventStream();
  const safe = opts.safe && {
    allow: opts.safe.allow,
    onBlocked: (blocked: BlockedRequest) => {
      opts.onBlocked?.(blocked);
      events.send('blocked', blocked);
    },
  };
  const proxy = new TargetProxy(opts.target, safe ?? null);
  const config: CanvasConfig = {
    target: proxy.target.href,
    appPort: 0,
    safe: !!safe,
    allow: safe ? safe.allow : [],
    person: '',
  };
  // Sent edits live here; .canvas/edits.json goes in the project root, or the folder given when it has no package.json.
  const root = (await detectProject(opts.project)).root ?? path.resolve(opts.project);
  // Who did what: you (by your git name), Claude (over MCP) or the canvas (verification).
  const person = await localPerson(root);
  config.person = person.name;
  const activity = new ActivityLog(root, (e) => events.send('activity', e));
  await activity.load();
  const edits = new EditStore(
    root,
    (list) => events.send('edits', list),
    (event, edit, who, detail) => {
      activity.record(event, edit, who, detail);
      // A thread's request is done once every edit it became is verified: the canvas resolves it.
      if (event === 'verified' && edit.thread && threadVerified(edits.list(), edit.thread)) {
        const thread = comments.get(edit.thread);
        if (thread && !thread.resolved) comments.setResolved(thread.id, true, CANVAS).catch(() => {});
      }
    },
  );
  await edits.load();
  const api = editsApi(edits, person);
  // Comment threads, in .canvas/comments.json: shared through git, so a pull shows up while running.
  const comments = new CommentStore(
    root,
    (threads, rev) => events.send('comments', { threads, rev }),
    (event, thread, who, body) => activity.recordThread(event, thread, who, body),
  );
  await comments.load();
  const stopWatching = comments.watch();
  const commentApi = commentsApi(comments, person);
  const context = contextCache(opts.project);
  // The project's dev server, if someone asks the canvas to start it.
  const devServer = new DevServer(root, proxy.target.href);
  const stopDevServer = () => devServer.stop();
  process.once('exit', stopDevServer);
  // The board itself, in .canvas/board.json: the same for every browser, and shared through git like comments.
  const savedBoard = new BoardFile(root);
  await savedBoard.load();
  // The shell's current names for screens and elements, for resolve_name.
  let names: NamedThing[] = [];
  // The notes and lines on the board, for get_board_notes; null until a canvas tab has reported them.
  let boardNotes: BoardNotes | null = null;
  // A variant Claude proposes goes to the open canvas, which builds it; null when one is listening.
  const propose = (p: Proposal) => {
    if (!events.listeners) return 'The canvas is not open in a browser, so there is nowhere to show a variant.';
    // The screen must exist: by copied name, or a page an ordinary screen shows.
    const screens = names.filter((n) => n.kind === 'screen');
    const page = (s: string) => s.split('#')[0];
    const byName = 'match' in resolveName(screens, p.screen);
    const byPath = p.screen.startsWith('/') && screens.some((n) => page(n.page) === page(p.screen));
    if (screens.length && !byName && !byPath) {
      const list = screens.map((n) => n.name).join('; ');
      return `No screen called "${p.screen}". Screens: ${list}. Use one of these names, or a page one of them shows.`;
    }
    events.send('propose-variant', p);
    return null;
  };
  // Edits Claude suggests for a thread preview in the open canvas, on a screen showing the thread's page.
  const suggest = (s: Suggestion) => {
    if (!events.listeners) return 'The canvas is not open in a browser, so there is nowhere to preview edits.';
    const page = (p: string) => p.split('#')[0];
    const shown = names.some((n) => n.kind === 'screen' && page(n.page) === page(s.page));
    if (names.length && !shown) {
      return `No screen shows ${s.page}. Ask the user to open it in the canvas, or change the source and reply.`;
    }
    events.send('suggest-edits', s);
    return null;
  };
  // A screen Claude asks for goes on the open canvas's board.
  const addScreen = (r: ScreenRequest) => {
    if (!events.listeners) return 'The canvas is not open in a browser, so there is no board to add a screen to.';
    if (names.filter((n) => n.kind === 'screen').length >= MAX_SCREENS) {
      return `The board already has ${MAX_SCREENS} screens; ask the user to remove some first.`;
    }
    events.send('add-screen', r);
    return null;
  };
  // What Claude is doing: shown on the canvas, and gone a minute after it last did something.
  let agentStatus: AgentStatus | null = null;
  let statusFade: NodeJS.Timeout | undefined;
  const setStatus = (status: AgentStatus | null) => {
    agentStatus = parseAgentStatus(status);
    events.send('agent', agentStatus);
    clearTimeout(statusFade);
    if (agentStatus) statusFade = setTimeout(() => setStatus(null), STATUS_FADE).unref();
  };
  const mcp = mcpHandler(edits, context, {
    names: () => names,
    setStatus,
    // Through the app's own origin and proxy, so it sees what a screen sees, and safe mode still applies.
    screenshot: (page, device, fullPage) =>
      takeScreenshot(`http://localhost:${config.appPort}${page}`, deviceByName(device), fullPage),
    addScreen,
    boardNotes: () => boardNotes,
    propose,
    suggest,
    activity,
    comments,
  });
  const shell = opts.dev ? await devShell() : staticShell(path.join(REPO, 'dist/shell'));
  const inspector = opts.dev ? devInspector : staticInspector(path.join(REPO, 'dist/inspector.js'));

  // The app's origin: the proxied app and the inspector it loads; the canvas itself isn't served here.
  const app = http.createServer((req, res) => {
    const url = req.url ?? '/';
    if (url.split('?')[0] === INSPECTOR_PATH) {
      inspector(res).catch((err: Error) => fail(res, err));
    } else if (url === '/__canvas' || url.startsWith(BASE)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('The canvas is on its own port.');
    } else {
      proxy.web(req, res);
    }
  });
  app.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').startsWith(BASE)) socket.destroy();
    else proxy.upgrade(req, socket, head);
  });

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    for (const [name, value] of Object.entries(NO_FRAMING)) res.setHeader(name, value);
    if (url === '/__canvas' || !url.startsWith(BASE)) {
      // The app lives on its own port; anything else here goes to the canvas.
      res.writeHead(302, { location: BASE }).end();
    } else if (url === `${BASE}api/config`) {
      json(res, config);
    } else if (url === `${BASE}api/app`) {
      if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
      devServer.status().then(
        (status) => json(res, status),
        (err: Error) => fail(res, err),
      );
    } else if (url === `${BASE}api/app/start` && req.method === 'POST') {
      if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
      devServer.start().then(
        (started) => json(res, { started }, started ? 200 : 409),
        (err: Error) => fail(res, err),
      );
    } else if (url === `${BASE}api/events`) {
      events.subscribe(req, res);
    } else if (url === `${BASE}api/names` && req.method === 'POST') {
      if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
      readJson(req).then(
        (body) => {
          names = parseNames(body);
          json(res, { count: names.length });
        },
        (err: Error) => json(res, { error: err.message }, 400),
      );
    } else if (url === `${BASE}api/board` && req.method === 'POST') {
      if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
      readJson(req).then(
        (body) => {
          boardNotes = parseBoardNotes(body);
          json(res, { notes: boardNotes.notes.length, lines: boardNotes.lines.length });
        },
        (err: Error) => json(res, { error: err.message }, 400),
      );
    } else if (url === `${BASE}api/agent`) {
      json(res, agentStatus);
    } else if (url === `${BASE}api/board/saved`) {
      if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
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
    } else if (url.split('?')[0] === `${BASE}api/activity`) {
      const q = new URL(url, 'http://x').searchParams;
      json(res, activity.recent(Math.min(Number(q.get('limit')) || 100, 500), q.get('page') ?? undefined));
    } else if (url === `${BASE}api/context`) {
      context().then(
        (c) => json(res, c),
        (err: Error) => fail(res, err),
      );
    } else if (url === `${BASE}api/project`) {
      // Read fresh each time: installing Tailwind or editing @theme shows up on the next load.
      detectProject(opts.project).then(
        (info) => json(res, info),
        (err: Error) => fail(res, err),
      );
    } else if (url.split('?')[0] === MCP_PATH) {
      mcp(req, res).catch((err: Error) => fail(res, err));
    } else if (url.split('?')[0].startsWith(`${BASE}api/comments`)) {
      commentApi(req, res).catch((err: Error) => json(res, { error: err.message }, 400));
    } else if (url.startsWith(`${BASE}api/edits`)) {
      api(req, res).catch((err: Error) => json(res, { error: err.message }, 400));
    } else {
      shell(req, res, () => res.writeHead(404).end());
    }
  });
  // Shell HMR runs on its own port in dev; nothing else upgrades on the canvas's port.
  server.on('upgrade', (_req, socket) => socket.destroy());

  const listen = (s: http.Server, port: number) =>
    new Promise<number>((resolve, reject) => {
      s.once('error', reject);
      s.listen(port, () => resolve((s.address() as AddressInfo).port));
    });
  const shellPort = await listen(server, opts.port);
  try {
    config.appPort = await listen(app, opts.appPort ?? (opts.port ? opts.port + 1 : 0));
  } catch (err) {
    server.close();
    throw Object.assign(err as Error, { appPort: true });
  }
  proxy.shellPort = shellPort;
  server.on('close', () => {
    stopWatching();
    app.close();
    devServer.stop();
    process.off('exit', stopDevServer);
  });
  return Object.assign(server, { app });
}

async function devShell(): Promise<Connect.NextHandleFunction> {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: path.join(REPO, 'vite.config.ts'),
    server: { middlewareMode: true, hmr: { port: 24679 } },
  });
  return (req, res) =>
    vite.middlewares(req, res, () => {
      res.writeHead(404).end();
    });
}

function staticShell(dir: string): Connect.NextHandleFunction {
  return async (req, res) => {
    const rel = decodeURIComponent((req.url ?? '').slice(BASE.length).split('?')[0]);
    let file = path.join(dir, rel);
    if (!file.startsWith(dir)) return void res.writeHead(403).end();
    // SPA fallback: anything that isn't a file is the shell's index.html.
    if (!rel || !(await exists(file))) file = path.join(dir, 'index.html');
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      fail(res, new Error(`Shell not built. Run \`npm run build\` (looked in ${dir}).`));
    }
  };
}

async function devInspector(res: http.ServerResponse): Promise<void> {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: [path.join(REPO, 'src/inspector/index.ts')],
    bundle: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    sourcemap: 'inline',
  });
  sendScript(res, result.outputFiles[0].contents);
}

function staticInspector(file: string) {
  return async (res: http.ServerResponse) => sendScript(res, await fs.readFile(file));
}

function sendScript(res: http.ServerResponse, body: Uint8Array): void {
  res.writeHead(200, { 'content-type': MIME['.js'], 'cache-control': 'no-store' });
  res.end(body);
}

const CONTEXT_TTL = 5000;

/**
 * The project context, rebuilt at most every few seconds (it reads the
 * project's CSS and file tree) and mirrored into `.canvas/context.json`.
 */
function contextCache(project: string): () => Promise<ProjectContext> {
  let cached: { at: number; value: Promise<ProjectContext> } | null = null;
  return () => {
    if (cached && Date.now() - cached.at < CONTEXT_TTL) return cached.value;
    const value = detectProject(project).then(async (info) => {
      const ctx = await buildContext(info);
      if (info.root) {
        const dir = path.join(info.root, '.canvas');
        await fs.mkdir(dir, { recursive: true }).catch(() => {});
        await fs.writeFile(path.join(dir, 'context.json'), `${JSON.stringify(ctx, null, 2)}\n`).catch(() => {});
      }
      return ctx;
    });
    cached = { at: Date.now(), value };
    value.catch(() => (cached = null));
    return value;
  };
}

/**
 * The shell's side of the edit store: `GET /api/edits` lists, `POST` sends,
 * `POST /api/edits/status` records a verification result, and
 * `POST /api/edits/withdraw` takes back discarded edits.
 */
function editsApi(store: EditStore, person: Actor) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const route = (req.url ?? '').slice(`${BASE}api/edits`.length).split('?')[0];
    if (req.method === 'GET' && route === '') return json(res, store.list());
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const body = (await readJson(req)) as Record<string, unknown> | null;
    if (route === '') {
      store.send(parseEdits(body), person);
    } else if (route === '/status') {
      const status = body?.status as EditStatus;
      if (typeof body?.id !== 'string' || !EDIT_STATUSES.includes(status)) throw new Error('need id and status');
      // Verification results only land on an edit that's still applied: a resend meanwhile wins.
      const current = store.get(body.id)?.status;
      if ((status === 'verified' || status === 'failed') && current && current !== 'applied') {
        return json(res, { error: `edit ${body.id} is ${current}, not applied` }, 409);
      }
      // From the shell, verified/failed come from measuring (the canvas); anything else is the person.
      const who = status === 'verified' || status === 'failed' ? CANVAS : person;
      const result = store.setStatus(body.id, status, typeof body.reason === 'string' ? body.reason : undefined, who);
      if (typeof result === 'string') return json(res, { error: result }, 404);
    } else if (route === '/withdraw') {
      const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : undefined;
      store.remove(ids, person);
    } else {
      return json(res, { error: 'not found' }, 404);
    }
    json(res, store.list());
  };
}

/**
 * The shell's side of the comment store: `GET /api/comments` lists threads;
 * `POST` starts one, and `/reply`, `/resolve`, `/move`, `/delete` and `/ask` (hand it to
 * Claude, or `asking: false` to take it back) change one. Each
 * answers with every thread and the store's revision, plus the one it touched.
 */
function commentsApi(store: CommentStore, person: Actor) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const route = (req.url ?? '').slice(`${BASE}api/comments`.length).split('?')[0];
    const answer = (extra: object = {}) => json(res, { threads: store.list(), rev: store.revision(), ...extra });
    if (req.method === 'GET' && route === '') return answer();
    if (req.method !== 'POST') return json(res, { error: 'method not allowed' }, 405);
    if (!sameOrigin(req) || !localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const body = (await readJson(req)) as Record<string, unknown> | null;
    const id = typeof body?.id === 'string' ? body.id : '';
    let result: Thread | string;
    if (route === '') {
      const anchor = parseAnchor(body?.anchor);
      if (!anchor) return json(res, { error: 'need an anchor' }, 400);
      const breakpoint = typeof body?.breakpoint === 'string' ? body.breakpoint : undefined;
      result = await store.create({ anchor, breakpoint, body: body?.body }, person);
    } else if (route === '/reply') {
      result = await store.reply(id, body?.body, person);
    } else if (route === '/resolve') {
      result = await store.setResolved(id, body?.resolved !== false, person);
    } else if (route === '/move') {
      const anchor = parseAnchor(body?.anchor);
      if (!anchor) return json(res, { error: 'need an anchor' }, 400);
      const breakpoint = typeof body?.breakpoint === 'string' ? body.breakpoint : undefined;
      result = await store.move(id, anchor, breakpoint, person);
    } else if (route === '/delete') {
      result = await store.remove(id, person);
    } else if (route === '/ask') {
      result = await store.ask(id, body?.asking !== false, person);
    } else {
      return json(res, { error: 'not found' }, 404);
    }
    if (typeof result === 'string') {
      const status = result === store.trouble() ? 409 : store.get(id) || route === '' ? 400 : 404;
      return json(res, { error: result }, status);
    }
    answer({ thread: result });
  };
}

/** Server-sent events to every open shell (one per browser tab). */
class EventStream {
  private readonly clients = new Set<http.ServerResponse>();

  subscribe(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    this.clients.add(res);
    req.on('close', () => this.clients.delete(res));
  }

  /** Open shells listening. */
  get listeners(): number {
    return this.clients.size;
  }

  send(event: string, data: unknown): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) res.write(frame);
  }
}

function fail(res: http.ServerResponse, err: Error): void {
  if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(err.message);
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    (s) => s.isFile(),
    () => false,
  );
}
