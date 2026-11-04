import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { localPerson } from './activity.ts';
import { mcpEndpoint } from './canvas/mcpEndpoint.ts';
import { startRuns } from './canvas/runs.ts';
import { appServer, listen, shellServer } from './canvas/servers.ts';
import { openStores } from './canvas/stores.ts';
import { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import { contextCache } from './context.ts';
import { detectProject } from './detect.ts';
import { DevServer } from './devServer.ts';
import { DraftFiles } from './drafts.ts';
import { EventStream } from './events.ts';
import { type ReviewOptions, TargetProxy } from './proxy.ts';
import { canvasRoutes } from './routes.ts';
import type { BlockedRequest } from './safe.ts';
import { commentsApi, editsApi } from './shellApi.ts';
import { shellAssets } from './shellFiles.ts';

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

/** Where the project's `.canvas/` goes. */
async function projectRoot(project: string): Promise<string> {
  // Sent edits live here; .canvas/edits.json goes in the project root, or the folder given when it has no package.json.
  // Its real path: the sandbox a run works in matches real paths only, so through a symlink it would protect nothing.
  return fs.realpath((await detectProject(project)).root ?? path.resolve(project));
}

/** Safe mode's settings, with what it refuses going to the caller and the shell. */
function safeMode({ safe, onBlocked }: CanvasOptions, events: EventStream) {
  return (
    safe && {
      allow: safe.allow,
      onBlocked: (blocked: BlockedRequest) => {
        onBlocked?.(blocked);
        events.send('blocked', blocked);
      },
    }
  );
}

/** Listen on the app's port. If it's taken the canvas's port is let go too, and the error says which it was. */
async function listenForApp(app: http.Server, server: http.Server, port: number): Promise<number> {
  try {
    return await listen(app, port);
  } catch (err) {
    server.close();
    throw Object.assign(err as Error, { appPort: true });
  }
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
  const safe = safeMode(opts, events);
  const proxy = new TargetProxy(opts.target, safe ?? null, undefined, opts.review);
  const root = await projectRoot(opts.project);
  const person = await localPerson(root);
  const config: CanvasConfig = {
    target: proxy.target.href,
    appPort: 0,
    safe: !!safe,
    allow: safe ? safe.allow : [],
    review: !!opts.review,
    person: person.name,
  };
  const claude = new ClaudeOnCanvas(events);
  const token = randomUUID();
  const runs = await startRuns({
    root,
    token,
    claudeBin: opts.claudeBin,
    review: opts.review,
    events,
    claude,
    shellPort: () => shellPort,
  });
  const stores = await openStores(root, events, runs);
  const context = contextCache(opts.project);
  const drafts = new DraftFiles(root);
  // The project's dev server, if someone asks the canvas to start it.
  const devServer = new DevServer(root, proxy.target.href, !!opts.noApp);
  // Whatever way the canvas goes, what it started goes with it.
  const stopStarted = () => {
    runs.close();
    devServer.stop();
  };
  process.once('exit', stopStarted);
  const mcp = mcpEndpoint({
    stores,
    context,
    runs,
    token,
    appPort: () => config.appPort,
    drafts,
    claude,
    person,
    target: proxy.target,
    noApp: opts.noApp,
  });
  const { shell, inspector } = await shellAssets(opts.dev);
  const app = appServer({ proxy, drafts, inspector, noApp: opts.noApp });
  const server = shellServer(
    canvasRoutes({
      config: () => config,
      events,
      claude,
      runs,
      devServer,
      savedBoard: stores.savedBoard,
      drafts,
      activity: stores.activity,
      context,
      project: () => detectProject(opts.project),
      mcp,
      comments: commentsApi(stores.comments, person),
      edits: editsApi(stores.edits, person),
      shell,
    }),
  );

  shellPort = await listen(server, opts.port);
  config.appPort = await listenForApp(app, server, opts.appPort ?? (opts.port ? opts.port + 1 : 0));
  proxy.shellPort = shellPort;
  server.on('close', () => {
    stores.stopWatching();
    app.close();
    stopStarted();
    process.off('exit', stopStarted);
  });
  return Object.assign(server, { app });
}
