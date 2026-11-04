import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { Thread } from '../src/shared/comment.ts';
import { deviceByName } from '../src/shared/devices.ts';
import { DRAFT_BASE } from '../src/shared/drafts.ts';
import { mentionsClaude } from '../src/shared/mentions.ts';
import { ActivityLog, CANVAS, localPerson } from './activity.ts';
import { BoardFile } from './board.ts';
import { APPLY_EDITS, answerThread } from './claude/prompt.ts';
import { ClaudeRuns } from './claude/runs.ts';
import { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import { CommentStore } from './comments.ts';
import { contextCache } from './context.ts';
import { detectProject } from './detect.ts';
import { DevServer } from './devServer.ts';
import { DraftFiles, pageServed, promoteDraft, serveDraft, serveNoApp } from './drafts.ts';
import { EditStore, threadVerified } from './edits.ts';
import { EventStream } from './events.ts';
import { BASE, fail, json, localHost } from './http.ts';
import { INSPECTOR_PATH } from './inject.ts';
import { MCP_PATH, mcpHandler } from './mcp.ts';
import { type ReviewOptions, TargetProxy } from './proxy.ts';
import { canvasRoutes } from './routes.ts';
import type { BlockedRequest } from './safe.ts';
import { takeScreenshot } from './screenshot.ts';
import { commentsApi, editsApi } from './shellApi.ts';
import { shellAssets } from './shellFiles.ts';

export { BASE };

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
  /** No app at all: the board holds drafts only, and `target` is never fetched. */
  noApp?: boolean;
  /** The target is a deployed site being reviewed, so safe mode is on and no source is expected to change here. */
  review?: ReviewOptions;
  /** The `claude` command for working from the board; without it, Claude only comes in over MCP. */
  claudeBin?: string;
}

/** What the shell learns from `/__canvas/api/config`. */
export interface CanvasConfig {
  target: string;
  /** Where the proxied app is served: same host as the shell, this port. */
  appPort: number;
  safe: boolean;
  allow: string[];
  /** Reviewing a deployed site. */
  review: boolean;
  /** Your name in comments and the activity log (the project's git user name). */
  person: string;
}

/** The canvas's server; `app` is the proxied app's, closed with it. */
export interface CanvasServer extends http.Server {
  app: http.Server;
}

/** Shell responses can't be framed: the app (or any page) can't embed the canvas to steer clicks. */
const NO_FRAMING = { 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" };

/** Work people hand to Claude from the board, for it to start on. */
interface HandOver {
  edits: () => void;
  thread: (thread: Thread) => void;
}

/** The project's edits, comments and activity, in its `.canvas/` folder, with changes going out over `events`. */
async function openStores(root: string, events: EventStream, handOver: HandOver) {
  // Who did what: you (by your git name), Claude (over MCP) or the canvas (verification).
  const activity = new ActivityLog(root, (e) => events.send('activity', e));
  await activity.load();
  const edits = new EditStore(
    root,
    (list) => events.send('edits', list),
    (event, edit, who, detail) => {
      activity.record(event, edit, who, detail);
      if (event === 'sent' && who.kind === 'person') handOver.edits();
      // A thread's request is done once every edit it became is verified: the canvas resolves it.
      if (event === 'verified' && edit.thread && threadVerified(edits.list(), edit.thread)) {
        const thread = comments.get(edit.thread);
        if (thread && !thread.resolved) comments.setResolved(thread.id, true, CANVAS).catch(() => {});
      }
    },
  );
  await edits.load();
  // Comment threads, in .canvas/comments.json: shared through git, so a pull shows up while running.
  const comments = new CommentStore(
    root,
    (threads, rev) => events.send('comments', { threads, rev }),
    (event, thread, who, body) => {
      activity.recordThread(event, thread, who, body);
      // Being asked, not everything that happens to a thread that's waiting: deleting one isn't a request.
      if (who.kind === 'person' && (event === 'asked' || (body && mentionsClaude(body)))) handOver.thread(thread);
    },
  );
  await comments.load();
  // The board itself, in .canvas/board.json: the same for every browser, and shared through git like comments.
  const savedBoard = new BoardFile(root);
  await savedBoard.load();
  return { activity, edits, comments, savedBoard, stopWatching: comments.watch() };
}

/** On this machine only: the canvas has no sign-in, and it can run things. */
const LOOPBACK = '127.0.0.1';

const listen = (s: http.Server, port: number) =>
  new Promise<number>((resolve, reject) => {
    s.once('error', reject);
    s.listen(port, LOOPBACK, () => resolve((s.address() as AddressInfo).port));
  });

interface AppServerOptions {
  proxy: TargetProxy;
  drafts: DraftFiles;
  inspector: (res: http.ServerResponse) => Promise<void>;
  noApp?: boolean;
}

/** The app's origin: the proxied app and the inspector it loads; the canvas itself isn't served here. */
function appServer({ proxy, drafts, inspector, noApp }: AppServerOptions): http.Server {
  const app = http.createServer((req, res) => {
    if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
    const url = req.url ?? '/';
    if (url.split('?')[0] === INSPECTOR_PATH) {
      inspector(res).catch((err: Error) => fail(res, err));
    } else if (url.startsWith(DRAFT_BASE)) {
      serveDraft(drafts, url, res, proxy.shellPort).catch((err: Error) => fail(res, err));
    } else if (noApp) {
      serveNoApp(res, proxy.shellPort);
    } else if (url === '/__canvas' || url.startsWith(BASE)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('The canvas is on its own port.');
    } else {
      proxy.web(req, res);
    }
  });
  app.on('upgrade', (req, socket, head) => {
    if (!localHost(req) || (req.url ?? '').startsWith(BASE)) socket.destroy();
    else proxy.upgrade(req, socket, head);
  });
  return app;
}

/** Why Claude can't be run from this canvas, if so. */
function whyNoRuns({ claudeBin, review }: CanvasOptions): string | undefined {
  if (!claudeBin) return 'Claude is switched off on this canvas.';
  if (review) {
    return "Claude doesn't run while reviewing a deployed site: its pages aren't yours, and there's no source here to change.";
  }
  return undefined;
}

/**
 * Two servers, two origins. The canvas's (`port`) serves the shell UI, its
 * API, events and MCP. The app's (`appPort`) serves the target app through the
 * proxy, plus the inspector script it injects, and nothing else of the canvas:
 * the app's own scripts run on that origin, so they can't read the canvas's
 * window or storage, and the canvas's API refuses their cross-origin requests.
 */
export async function startCanvas(opts: CanvasOptions): Promise<CanvasServer> {
  const events = new EventStream();
  let shellPort = opts.port;
  const safe = opts.safe && {
    allow: opts.safe.allow,
    onBlocked: (blocked: BlockedRequest) => {
      opts.onBlocked?.(blocked);
      events.send('blocked', blocked);
    },
  };
  const proxy = new TargetProxy(opts.target, safe ?? null, undefined, opts.review);
  // Sent edits live here; .canvas/edits.json goes in the project root, or the folder given when it has no package.json.
  // Its real path: the sandbox a run works in matches real paths only, so through a symlink it would protect nothing.
  const root = await fs.realpath((await detectProject(opts.project)).root ?? path.resolve(opts.project));
  const person = await localPerson(root);
  const config: CanvasConfig = {
    target: proxy.target.href,
    appPort: 0,
    safe: !!safe,
    allow: safe ? safe.allow : [],
    review: !!opts.review,
    person: person.name,
  };
  const handOver: HandOver = {
    edits: () => runs.ask(APPLY_EDITS, 'edits'),
    thread: (thread) => runs.ask(answerThread(thread), `thread:${thread.id}`),
  };
  const { activity, edits, comments, savedBoard, stopWatching } = await openStores(root, events, handOver);
  const context = contextCache(opts.project);
  const claude = new ClaudeOnCanvas(events);
  const token = randomUUID();
  const runs = new ClaudeRuns({
    root,
    bin: opts.claudeBin ?? 'claude',
    mcpUrl: () => `http://${LOOPBACK}:${shellPort}${MCP_PATH}`,
    token,
    disabled: whyNoRuns(opts),
    onState: (state) => events.send('claude', state),
    setStatus: claude.setStatus,
  });
  await runs.load();
  const drafts = new DraftFiles(root);
  const promote = (slug: string, page: string) =>
    promoteDraft(
      {
        drafts,
        canvasOpen: claude.canvasOpen,
        pageServed: async (p) => !opts.noApp && (await pageServed(proxy.target, p)),
        moveThreads: (from, to) => comments.movePage(from, to, person),
        swapPage: claude.swapPage,
      },
      slug,
      page,
    );
  // The project's dev server, if someone asks the canvas to start it.
  const devServer = new DevServer(root, proxy.target.href, !!opts.noApp);
  // Whatever way the canvas goes, what it started goes with it.
  const stopStarted = () => {
    runs.close();
    devServer.stop();
  };
  process.once('exit', stopStarted);
  const mcp = mcpHandler(
    edits,
    context,
    {
      names: claude.names,
      setStatus: claude.setStatus,
      // Through the app's own origin and proxy, so it sees what a screen sees, and safe mode still applies.
      screenshot: (page, device, fullPage) =>
        takeScreenshot(`http://localhost:${config.appPort}${page}`, deviceByName(device), fullPage),
      addScreen: claude.addScreen,
      boardNotes: claude.boardNotes,
      propose: claude.propose,
      suggest: claude.suggest,
      activity,
      comments,
      drafts: { drafts, promote },
    },
    { token, approvals: runs.approvals },
  );
  const { shell, inspector } = await shellAssets(opts.dev);

  const app = appServer({ proxy, drafts, inspector, noApp: opts.noApp });

  const routes = canvasRoutes({
    config: () => config,
    events,
    claude,
    runs,
    devServer,
    savedBoard,
    drafts,
    activity,
    context,
    project: () => detectProject(opts.project),
    mcp,
    comments: commentsApi(comments, person),
    edits: editsApi(edits, person),
    shell,
  });
  const server = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(NO_FRAMING)) res.setHeader(name, value);
    routes(req, res);
  });
  // Shell HMR runs on its own port in dev; nothing else upgrades on the canvas's port.
  server.on('upgrade', (_req, socket) => socket.destroy());

  shellPort = await listen(server, opts.port);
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
    stopStarted();
    process.off('exit', stopStarted);
  });
  return Object.assign(server, { app });
}
