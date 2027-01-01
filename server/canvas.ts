import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import type { AgentId } from '../src/shared/claude.ts';
import type { CodeChange } from '../src/shared/codeChange.ts';
import { type CodexNote, withCodexNote } from '../src/shared/codexNote.ts';
import type { ElementAsked } from '../src/shared/components.ts';
import { draftPage } from '../src/shared/drafts.ts';
import { PASS_HASH } from '../src/shared/pageKey.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import type { RouteSetting } from '../src/shared/routeSetting.ts';
import { localPerson } from './activity.ts';
import type { Agent } from './agents/types.ts';
import { AskedPaths } from './askedPaths.ts';
import { stampOf } from './boardStamp.ts';
import { mcpEndpoint } from './canvas/mcpEndpoint.ts';
import { ownPorts } from './canvas/ownPorts.ts';
import { sourceHereNotice, startRuns } from './canvas/runs.ts';
import { appServer, draftServer, listen, shellServer } from './canvas/servers.ts';
import { openStores, type Stores } from './canvas/stores.ts';
import { canvasUrl } from './canvasUrl.ts';
import type { ClaudeRuns } from './claude/runs.ts';
import { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import { canMarkSource } from './components/canMarkSource.ts';
import { ComponentReader } from './components/componentReader.ts';
import { whyNotServed } from './components/sheetServer.ts';
import { ComponentSheets } from './components/sheets.ts';
import { contextCache } from './context.ts';
import { declaredTokens } from './declaredTokens.ts';
import type { RouteReport } from './detect/routes.ts';
import { viteHmrPath } from './detect/viteHmr.ts';
import { detectProject } from './detect.ts';
import { DevServer } from './devServer.ts';
import { fileQueue } from './docCardQueue.ts';
import { DraftFiles } from './drafts.ts';
import { tidyDrafts } from './draftTidy.ts';
import { EventStream } from './events.ts';
import { oneAddress } from './oneAddress.ts';
import { announce, otherCanvases, otherCanvasNote } from './otherCanvas.ts';
import { clearStaleTemporaries, refuseWritesIn } from './ownFile.ts';
import { PageKeys } from './pageKeys.ts';
import { ownRoutes, pageSuggester, routeKnowledge } from './pageSuggestions.ts';
import { followPrivate, type PrivateNow } from './privateNow.ts';
import { readPrivateSetting } from './privateSetting.ts';
import { watchProjectCode } from './projectCode.ts';
import { isProtectedRoot, protectedRootNote } from './protectedRoot.ts';
import { type ReviewOptions, TargetProxy } from './proxy.ts';
import { appFetcher } from './publish/appFetch.ts';
import { oneAtATime } from './readBudget.ts';
import { RouteSettingFile } from './routeSetting.ts';
import { leaveOutSaid } from './routes/snapshots.ts';
import { canvasRoutes, type RouteOptions } from './routes.ts';
import type { BlockedRequest } from './safe.ts';
import { shellAssets } from './shellFiles.ts';
import { SnapshotFiles, snapshotsOn } from './snapshots.ts';
import { type StoryRead, storiesOf, storyIndexReader } from './stories.ts';
import { codexTmpNote, isInTempFolder, isUnderTmp, tempFolderNote } from './tempFolder.ts';
import { neverRunFrom } from './tools.ts';

/** The most of a sitemap that is read. */
const SITEMAP_MAX = 512 * 1024;
/** A Storybook's index.json, which is far longer than a sitemap: some 500 bytes a story. */
const STORY_INDEX_MAX = 5 * 1024 * 1024;
/** What is asked of the app to tell that it is the project's own server: Vite's client is the largest. */
const SHEET_CHECK_MAX = 1024 * 1024;

export interface CanvasOptions {
  /** Whether `--project` was given. When it wasn't, a home or root folder gets no `.canvas/` (protectedRoot.ts). Default: it was. */
  projectNamed?: boolean;
  target: string;
  /** The canvas's port: the shell, its API, events and MCP. */
  port: number;
  /**
   * The proxied app's port, a separate origin so the app's scripts can't reach
   * the canvas. Defaults to `port + 1` (and to a free port when `port` is 0).
   */
  appPort?: number;
  /** The drafts' port, an origin of their own, since Claude writes them. Defaults to the next one. */
  draftPort?: number;
  /** Serve the shell through Vite (with HMR) and rebuild the inspector per request. */
  dev: boolean;
  /** Refuse the app's writes (safe mode), except under these path prefixes. */
  safe?: { allow: string[] };
  /** Called for each request safe mode refuses, besides telling the shell. */
  onBlocked?: (blocked: BlockedRequest) => void;
  /**
   * Called with a link that lets a page act though it was refused, at most once a run, for the person alone to see. Only
   * where they'd see it and an agent wouldn't: left out, a page that was refused isn't told of a link.
   */
  onPageRefused?: (link: string) => void;
  /** The target project's source folder, read for framework detection. */
  project: string;
  /** No app at all: the board holds drafts only, and `target` is never fetched. */
  noApp?: boolean;
  /** The target is a deployed site being reviewed, so safe mode is on and no source is expected to change here. */
  review?: ReviewOptions;
  /**
   * The project's folder is the source of the deployed site the target is, so Claude may be asked to change it
   * (`--source-here`). Only what the person typed: nothing in the project's files, the environment or a request sets it.
   */
  sourceHere?: boolean;
  /** The `claude` command for working from the board; without it, Claude only comes in over MCP. */
  claudeBin?: string;
  /** The other agents on this machine, which the person can choose. Only the command line looks for them. */
  otherAgents?: Agent[];
  /** Whether the canvas may write simple class swaps itself (`--no-direct` says no). Default: it may, where `directSwapsOn` says. */
  direct?: boolean;
  /** The agent asked for by name. */
  agent?: AgentId;
  /**
   * Scripts of the project's package.json to start before the app's (`--also`). Only what the person typed: nothing
   * in the project's files turns one on.
   */
  also?: string[];
}

/** What the shell learns from `/__canvas/api/config`. */
interface CanvasConfig {
  target: string;
  /** Where the proxied app is served: same host as the shell, this port. */
  appPort: number;
  /** Where drafts are served: same host again, a third origin. */
  draftPort: number;
  safe: boolean;
  allow: string[];
  /** Reviewing a deployed site. */
  review: boolean;
  /** The target is a site on another machine, reviewed or not, so a change to the source shows only once it's deployed. */
  deployed: boolean;
  /** No app (`--no-app`): there are no pages to show, only drafts. */
  noApp: boolean;
  /** Whether this canvas can write simple class swaps itself (`directSwapsOn`); the person still has to turn it on. */
  direct: boolean;
  /** Whether this canvas says which component an element is in (`saysComponents`). */
  componentsOn: boolean;
  /** Whether every change to the project's code is heard of (`tellOfCode`): without it, that nothing changed isn't known. */
  codeHeard: boolean;
  /** Whether the project's build can say where each element is written (`canMarkSource`), for the advice to turn it on. */
  canMarkSource: boolean;
  /** Your name in comments and the activity log (the project's git user name). */
  person: string;
  /** Something to tell the person on opening, such as a saved board that couldn't be read. */
  notice: string | null;
  /** More to tell on opening, each a line the person can dismiss: another canvas on this project, a folder the system clears. */
  notices: string[];
  /** For a project under `/tmp`: more for one of the notices to say while Codex is the agent. */
  codexNote?: CodexNote;
  /**
   * Which project this is (`projectKey`): every project's canvas runs on the same port by default, so they share an
   * origin and its browser storage, and what a tab keeps there is kept under this.
   */
  project: string;
}

/** All of it that a program with no page's key is told: what another canvas, an older one too, tells a live one by. */
const toOthers = ({ project, appPort, safe }: CanvasConfig) => ({ project, appPort, safe });

/** A project's id from the real path of its folder: the same on every start, different for another folder. */
export const projectKey = (root: string): string => createHash('sha256').update(root).digest('hex').slice(0, 16);

/** The canvas's server; `app` and `draftsServer` are the other two origins, closed with it. */
export interface CanvasServer extends http.Server {
  app: http.Server;
  draftsServer: http.Server;
  /** Drafts set aside as it started, for it to say which (draftTidy.ts). */
  tidiedDrafts: string[];
  /** The project folder when nothing is saved there (protectedRoot.ts), for the command line to say so. */
  keepsNothingIn?: string;
  /** What the board is told on opening beyond its one notice (`CanvasConfig.notices`), for the command line to say too. */
  notices: string[];
}

/** Where the project's `.canvas/` goes. */
export async function projectRoot(project: string): Promise<string> {
  // Sent edits live here; .canvas/edits.json goes in the project root, or the folder given when it has no package.json.
  // Its real path: the sandbox a run works in matches real paths only, so through a symlink it would protect nothing.
  return fs.realpath((await detectProject(project)).root ?? path.resolve(project));
}

/** Safe mode's settings, with what it refuses going to the caller and the shell. */
function safeMode({ safe, onBlocked }: CanvasOptions, events: EventStream, root: string) {
  // A page of the app's can open sockets as fast as it likes, and each asks.
  const hmrPath = oneAtATime(() => viteHmrPath(root));
  return (
    safe && {
      allow: safe.allow,
      hmrPath,
      onBlocked: (blocked: BlockedRequest) => {
        onBlocked?.(blocked);
        events.send('blocked', blocked);
      },
    }
  );
}

/** Listen on one of the other ports. If it's taken those already listening let go too, and the error says which it was. */
async function listenOr(
  s: http.Server,
  others: http.Server[],
  port: number,
  which: 'appPort' | 'draftPort',
): Promise<number> {
  try {
    return await listen(s, port);
  } catch (err) {
    for (const other of others) other.close();
    throw Object.assign(err as Error, { [which]: true });
  }
}

function firstConfig(
  { target, keepsCookies }: Pick<TargetProxy, 'target' | 'keepsCookies'>,
  safe: ReturnType<typeof safeMode>,
  review: boolean,
  noApp: boolean,
  person: string,
  root: string,
  direct: boolean,
  components: Pick<CanvasConfig, 'componentsOn' | 'canMarkSource'>,
): CanvasConfig {
  return {
    project: projectKey(root),
    target: target.href,
    appPort: 0,
    draftPort: 0,
    safe: !!safe,
    allow: safe ? safe.allow : [],
    review,
    // With no app nothing is loaded from the target, so nothing waits for it.
    deployed: keepsCookies && !noApp,
    noApp,
    direct,
    ...components,
    codeHeard: false,
    person,
    notice: null,
    notices: [],
  };
}

/**
 * Tells the shell when the project's code changes (codeWatch.ts), and remembers the last change for a tab that connects
 * after it. Not for a site on another machine, which these files don't change until they're deployed, nor in a home
 * or root folder nobody named as the project.
 */
function tellOfCode(root: string, on: boolean, events: EventStream, config: CanvasConfig) {
  config.codeHeard = on;
  let last: CodeChange | null = null;
  let closed = false;
  let listening = false;
  let stopWatching = () => {};
  const changed = (change: CodeChange) => {
    last = change;
    events.send('code-changed', change);
  };
  // Not waited for: folder by folder, a big project takes a moment.
  if (on)
    void watchProjectCode(root, changed, () => (config.codeHeard = false)).then((stop) => {
      if (closed) return stop();
      listening = true;
      stopWatching = stop;
    });
  return {
    last: () => last,
    /** How many changes have been heard, or null while nothing is listening. */
    stamp: () => (listening ? (last?.count ?? 0) : null),
    stop: () => {
      closed = true;
      stopWatching();
    },
  };
}

/** What a page that's just connected needs to catch up. */
const whatsGoingOn = (runs: ClaudeRuns, stores: Stores, claude: ClaudeOnCanvas, codeChanged: CodeChange | null) => ({
  ...(codeChanged && { 'code-changed': codeChanged }),
  claude: runs.state(),
  edits: stores.edits.list(),
  'edit-takes': stores.takeHolds(),
  // A tab whose connection dropped may have missed a save: it looks if these aren't the ones it last had.
  'board-now': { savedAt: stampOf(stores.savedBoard.get()) },
  'tracked-edits': { revision: stores.trackedEdits.revision() },
  comments: { threads: stores.comments.list(), rev: stores.comments.revision() },
  agent: claude.status(),
  agents: claude.sayings(),
  // Cards for documents Claude wrote while no board was open.
  ...claude.docCards.pending(),
});

/** Each origin on its port: asked for by name, or the one after the last, or any if the canvas's was. */
async function listenAll(opts: CanvasOptions, server: http.Server, app: http.Server, draftsServer: http.Server) {
  const shellPort = await listen(server, opts.port);
  const appPort = await listenOr(app, [server], opts.appPort ?? (opts.port ? opts.port + 1 : 0), 'appPort');
  const draftPort = await listenOr(
    draftsServer,
    [server, app],
    opts.draftPort ?? (opts.port ? appPort + 1 : 0),
    'draftPort',
  );
  return { shellPort, appPort, draftPort };
}

/** The other two servers go with the canvas's, and so does whatever it started. */
function closeOthers(app: http.Server, draftsServer: http.Server, stopStarted: () => void): void {
  app.close();
  draftsServer.close();
  stopStarted();
  process.off('exit', stopStarted);
}

/** The target, the project's folder and who is working in it, before anything is started. */
async function openProject(opts: CanvasOptions, events: EventStream) {
  const root = await projectRoot(opts.project);
  neverRunFrom(root);
  const safe = safeMode(opts, events, root);
  const proxy = new TargetProxy(opts.target, safe ?? null, undefined, opts.review);
  const keepsNothing = opts.projectNamed === false && isProtectedRoot(root);
  if (keepsNothing) refuseWritesIn(root);
  else await clearStaleTemporaries(root);
  const person = await localPerson(root);
  const config = firstConfig(
    proxy,
    safe,
    !!opts.review,
    !!opts.noApp,
    person.name,
    root,
    directSwapsOn(opts, proxy, root),
    { componentsOn: saysComponents(opts, proxy, keepsNothing), canMarkSource: await canMarkSource(root) },
  );
  const code = tellOfCode(root, !opts.noApp && !proxy.keepsCookies && !keepsNothing, events, config);
  return { proxy, root, keepsNothing, person, config, code };
}
type Project = Awaited<ReturnType<typeof openProject>>;

/** Claude on the canvas, its runs, and the stores they work through; a page that connects is told how they stand. */
async function startClaude(
  opts: CanvasOptions,
  project: Project,
  events: EventStream,
  shellPort: () => number,
  leftOut: PrivateNow,
) {
  const { proxy, root, config, keepsNothing } = project;
  const claude = new ClaudeOnCanvas(events, undefined, fileQueue(root));
  await claude.docCards.load();
  const runs = await startRuns({
    root,
    claudeBin: opts.claudeBin,
    otherAgents: opts.otherAgents,
    agent: opts.agent,
    review: opts.review,
    target: proxy.target,
    noApp: opts.noApp,
    sourceHere: opts.sourceHere,
    events,
    claude,
    shellPort,
    ownPorts: ownPorts(shellPort, config),
    leaveOut: leftOut.selectors,
  });
  const stores = await openStores(root, events, runs);
  const { sourceHere, review, noApp } = opts;
  const deploys = sourceHereNotice({ sourceHere, review, noApp, target: proxy.target, root }, runs.state().unavailable);
  if (deploys) config.notices.push(deploys);
  config.notice = keepsNothing ? protectedRootNote(root) : stores.savedBoard.notice;
  if (stores.trackedEdits.notice) config.notices.push(stores.trackedEdits.notice);
  events.onConnect(() => whatsGoingOn(runs, stores, claude, project.code.last()));
  return { claude, runs, stores };
}

/** What watches or runs beside the canvas: the drafts' files, and the project's dev server; both go with it. */
function startWatchers(
  { proxy, root, config }: Project,
  runs: ClaudeRuns,
  events: EventStream,
  opts: CanvasOptions,
  shellPort: () => number,
) {
  const drafts = new DraftFiles(root);
  // A draft's file changed by anything but the canvas (a script, an editor, git) is shown again on its screens.
  const stopDraftWatch = drafts.watch((slugs) => events.send('drafts-changed', { pages: slugs.map(draftPage) }));
  // The project's dev server, if someone asks the canvas to start it.
  // It reaches the app through the proxy's address, so if the script comes up on another port, the proxy follows.
  const devServer = new DevServer(root, proxy.address, !!opts.noApp, {
    ownPorts: ownPorts(shellPort, config),
    also: opts.also,
  });
  // Whatever way the canvas goes, what it started goes with it.
  const stopStarted = () => {
    runs.close();
    devServer.stop();
  };
  process.once('exit', stopStarted);
  return { drafts, devServer, stopDraftWatch, stopStarted };
}

/**
 * Last-seen snapshots of screens, for a board opened with the app down: not of a deployed site, whose logged-in pages
 * have no business on disk, and only while the app answers.
 */
function openSnapshots(opts: CanvasOptions, { proxy, root }: Project, devServer: DevServer): SnapshotFiles {
  return new SnapshotFiles(root, {
    on: !proxy.keepsCookies && !opts.noApp,
    appUp: () => devServer.status().then((s) => s.up),
    pageStatus: (page) => proxy.pages.of(page),
    privateSetting: () => readPrivateSetting(root),
  });
}

/**
 * Whether this canvas says which component an element is in: only where the screens show the project's own source, or
 * someone said with `--source-here` that the source here is the site's.
 */
const saysComponents = (opts: CanvasOptions, proxy: Pick<TargetProxy, 'keepsCookies'>, keepsNothing: boolean) =>
  !opts.review && !opts.noApp && !keepsNothing && (!proxy.keepsCookies || !!opts.sourceHere);

/**
 * Whether this canvas has direct class swaps (SPEC.md section 6b). Not with `--no-direct`, and only where the
 * project's source is what the screens show: not for a deployed or remote site, a board of drafts, or a home or root
 * folder. Each project's switch, off until someone turns it on, is the board's own (src/shell/directSetting.ts).
 */
const directSwapsOn = (opts: CanvasOptions, proxy: Pick<TargetProxy, 'keepsCookies'>, root: string): boolean =>
  opts.direct !== false && !opts.review && !opts.noApp && !proxy.keepsCookies && !isProtectedRoot(root);

/** What the canvas has made by the time its servers are built. */
interface Parts {
  opts: CanvasOptions;
  project: Project;
  events: EventStream;
  claude: ClaudeOnCanvas;
  runs: ClaudeRuns;
  stores: Stores;
  leftOut: PrivateNow;
  /** What the project is, as it is now. */
  detected: () => Promise<ProjectInfo>;
  context: ReturnType<typeof contextCache>;
  drafts: DraftFiles;
  devServer: DevServer;
  snapshots: SnapshotFiles;
  pages: ReturnType<typeof pageSuggester>;
  stories: () => Promise<StoryRead>;
  declared: RouteOptions['declared'];
  editRoutes: () => Promise<RouteReport & { setting: RouteSetting }>;
  routeSetting: RouteSettingFile;
  mcp: ReturnType<typeof mcpEndpoint>;
  components: ComponentReader | null;
  sheets: ComponentSheets | null;
  /** What a site elsewhere has been asked for by its own pages (askedPaths.ts). */
  asked: AskedPaths;
  shellPort: () => number;
}

/** The app's and the drafts' servers, and the routes of the canvas's own (not yet listening), once the shell's files are read. */
async function buildServers(parts: Parts) {
  const {
    opts,
    project,
    events,
    claude,
    runs,
    stores,
    context,
    drafts,
    devServer,
    snapshots,
    pages,
    stories,
    mcp,
    asked,
    leftOut,
  } = parts;
  const { proxy, root, config, person } = project;
  const { components } = parts;
  const { shell, inspector, early, reader } = await shellAssets(opts.dev);
  const appPort = () => config.appPort;
  const app = appServer({
    proxy,
    asked,
    inspector,
    early,
    draftPort: () => config.draftPort,
    appPort,
    noApp: opts.noApp,
  });
  const kept = snapshotsOn(stores.savedBoard.get());
  // Drafts whose files are unchanged for 14 days and that are on no screen (nor linked to from a draft that is) are
  // set aside, and the canvas says which (draftTidy.ts).
  const tidiedDrafts = await tidyDrafts(root, stores.savedBoard.get()).catch(() => []);
  if (kept && snapshots.on) void snapshots.prune(kept).catch(() => {});
  const draftsServer = draftServer({
    drafts,
    snapshots,
    inspector,
    snapshotReader: reader,
    appPort,
    shellPort: parts.shellPort,
  });
  const { onPageRefused } = opts;
  const routes = canvasRoutes({
    config: async (toPage) =>
      toPage ? { ...config, ...(await leaveOutSaid(() => readPrivateSetting(root))) } : toOthers(config),
    root,
    pageKeys: new PageKeys({
      run: () => runs.workingOn(),
      onRefused: onPageRefused && ((pass) => onPageRefused(`${canvasUrl(parts.shellPort())}${PASS_HASH}${pass}`)),
    }),
    direct: config.direct,
    components,
    sheets: parts.sheets,
    events,
    claude,
    runs,
    devServer,
    savedBoard: stores.savedBoard,
    saves: stores.saves,
    trackedEdits: stores.trackedEdits,
    fits: stores.fits,
    drafts,
    snapshots,
    docs: stores.docs,
    hiddenDocs: stores.hiddenDocs,
    hiddenCopies: stores.hiddenCopies,
    activity: stores.activity,
    context,
    project: parts.detected,
    declared: parts.declared,
    pages,
    stories: async () => {
      const { stories: list, why } = await stories();
      return { stories: list, ...(why && { unread: why }) };
    },
    routes: parts.editRoutes,
    routeSetting: parts.routeSetting,
    mcp,
    comments: stores.comments,
    privateNow: leftOut,
    edits: stores.edits,
    person,
    shell: oneAddress(shell),
  });
  return { routes, app, draftsServer, tidiedDrafts };
}

type Styles = ReturnType<typeof contextCache>['styles'];

/** A token's declarations read now from the folder the context reads; a home or root folder is no project. */
function declaredNow(opts: CanvasOptions, detected: Parts['detected'], keepsNothing: boolean, styles: Styles) {
  return async (name: string) => {
    if (keepsNothing) return null;
    const { root } = await detected();
    return declaredTokens(root ?? path.resolve(opts.project), name, styles);
  };
}

/**
 * Other canvases already open on this project are told, then this one leaves its own entry for the ones that start
 * later (otherCanvas.ts). Nothing is refused: they only share a board file, and the person decides what to close. The
 * entry goes with this canvas, however it ends.
 */
async function meetOthers({ root, config, keepsNothing }: Project, server: http.Server, port: number): Promise<void> {
  if (keepsNothing) return;
  if (isInTempFolder(root)) config.notices.push(tempFolderNote);
  if (isUnderTmp(root)) config.codexNote = { after: tempFolderNote, add: codexTmpNote };
  const others = await otherCanvases(root, config.project, process.pid).catch(() => []);
  if (others.length) config.notices.push(otherCanvasNote(others));
  const stop = await announce(root, { pid: process.pid, port, startedAt: Date.now() });
  server.on('close', stop);
  process.once('exit', stop);
}

/**
 * Three servers, three origins. The canvas's (`port`) serves the shell UI, its
 * API, events and MCP. The app's (`appPort`) serves the target app through the
 * proxy, plus the inspector script it injects, and nothing else of the canvas:
 * the app's own scripts run on that origin, so they can't read the canvas's
 * window or storage, and the canvas's API refuses their cross-origin requests.
 * The drafts' (`draftPort`) keeps pages Claude wrote away from both.
 */
export async function startCanvas(opts: CanvasOptions): Promise<CanvasServer> {
  const events = new EventStream();
  let shellPort = opts.port;
  const getShellPort = () => shellPort;
  const project = await openProject(opts, events);
  const { proxy, root, config, person, keepsNothing } = project;
  // What the project leaves out of every copy of a page, changed by hand: every tab asks again, and tells its screens.
  const leftOut = await followPrivate(root, () => events.send('private-setting', {}));
  const { claude, runs, stores } = await startClaude(opts, project, events, getShellPort, leftOut);
  const context = contextCache(opts.project, !keepsNothing, project.code.stamp);
  const { drafts, devServer, stopDraftWatch, stopStarted } = startWatchers(project, runs, events, opts, getShellPort);
  const snapshots = openSnapshots(opts, project, devServer);
  // However many ask at once, a tab each or a program over and over, the project is gone through once at a time.
  const detected = oneAtATime(() => detectProject(opts.project));
  const named = {
    project: detected,
    app: () => (opts.noApp || proxy.keepsCookies ? null : { live: proxy.address.live, named: proxy.address.named }),
    fetchApp: appFetcher(SITEMAP_MAX),
  };
  const pages = oneAtATime(pageSuggester(named));
  const stories = storyIndexReader({ app: named.app, fetchApp: appFetcher(STORY_INDEX_MAX) });
  // Which param routes are one page for edits: what the project's code names, and what the person says of it.
  const routeSetting = new RouteSettingFile(root);
  const stopRouteWatch = routeSetting.watch(() => events.send('route-setting', {}));
  const readRoutes = oneAtATime(ownRoutes(named.project));
  const editRoutes = async () => ({ ...(await readRoutes()), setting: await routeSetting.read() });
  const asked = new AskedPaths();
  const components = config.componentsOn ? new ComponentReader(root, project.code.stamp) : null;
  const askApp = appFetcher(SHEET_CHECK_MAX);
  const whyNotServedHere = async (base: string) => {
    const at = named.app();
    return at ? whyNotServed(root, base, at.live.origin, askApp) : { why: null };
  };
  const sheets = components && new ComponentSheets(root, components, { stories, whyNotServed: whyNotServedHere });
  const mcp = mcpEndpoint({
    ...(components && {
      owner: (el: ElementAsked) => components.owner(el),
      components: (query: string, most: number) => components.listed(query, most),
    }),
    // Only a site elsewhere holds a draft to what was asked for, so only there is anything read for it.
    ...(proxy.keepsCookies && { asked }),
    stores,
    snapshots,
    leftOut,
    context,
    runs,
    appPort: () => config.appPort,
    draftPort: () => config.draftPort,
    routes: oneAtATime(routeKnowledge(named)),
    stories: storiesOf(stories),
    editRoutes,
    drafts,
    claude,
    person,
    target: proxy.address,
    noApp: opts.noApp,
    pageHeaders: opts.review?.headers,
    visitor: proxy.keepsCookies ? proxy.visitor.cookie : undefined,
    onlyKnownPages: !!opts.sourceHere && proxy.keepsCookies,
  });
  const { routes, app, draftsServer, tidiedDrafts } = await buildServers({
    detected,
    declared: declaredNow(opts, detected, keepsNothing, context.styles),
    asked,
    components,
    sheets,
    opts,
    project,
    events,
    claude,
    runs,
    stores,
    leftOut,
    context,
    drafts,
    devServer,
    snapshots,
    pages,
    stories,
    editRoutes,
    routeSetting,
    mcp,
    shellPort: getShellPort,
  });
  const server = shellServer(routes, opts.dev);

  const ports = await listenAll(opts, server, app, draftsServer);
  shellPort = ports.shellPort;
  config.appPort = ports.appPort;
  config.draftPort = ports.draftPort;
  proxy.shellPort = shellPort;
  await meetOthers(project, server, shellPort);
  server.on('close', () => {
    stores.stopWatching();
    project.code.stop();
    stopDraftWatch();
    leftOut.stop();
    stopRouteWatch();
    closeOthers(app, draftsServer, stopStarted);
    if (keepsNothing) refuseWritesIn(root, false);
  });
  return Object.assign(server, {
    app,
    draftsServer,
    tidiedDrafts,
    notices: withCodexNote(config.notices, config.codexNote ?? null, runs.state().agent),
    ...(keepsNothing && { keepsNothingIn: root }),
  });
}
