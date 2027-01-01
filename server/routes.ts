import type http from 'node:http';
import type { Connect } from 'vite';
import type { Actor } from '../src/shared/activity.ts';
import type { ProjectContext } from '../src/shared/context.ts';
import { PAGE_KEY } from '../src/shared/pageKey.ts';
import type { PageSuggestion } from '../src/shared/pageSuggestions.ts';
import type { ProjectInfo } from '../src/shared/project.ts';
import type { RouteSetting } from '../src/shared/routeSetting.ts';
import type { StoryList } from '../src/shared/stories.ts';
import type { TokenDeclaration } from '../src/shared/tokens.ts';
import type { ActivityLog } from './activity.ts';
import type { BoardFile } from './board.ts';
import type { ClaudeRuns } from './claude/runs.ts';
import type { ClaudeOnCanvas } from './claudeOnCanvas.ts';
import type { CommentStore } from './comments.ts';
import type { ComponentReader } from './components/componentReader.ts';
import type { ComponentSheets } from './components/sheets.ts';
import type { RouteReport } from './detect/routes.ts';
import type { DevServer } from './devServer.ts';
import type { DocFiles } from './documents.ts';
import type { DraftFiles } from './drafts.ts';
import type { EditStore } from './edits.ts';
import type { EventStream } from './events.ts';
import type { FitsFile } from './fitsFile.ts';
import type { HiddenCopies } from './hiddenCopies.ts';
import { BASE, json, localHost, safely, sameOrigin } from './http.ts';
import type { PageKeys } from './pageKeys.ts';
import type { PrivateNow } from './privateNow.ts';
import type { RouteSettingFile } from './routeSetting.ts';
import { boardRoutes } from './routes/board.ts';
import { claudeRoutes } from './routes/claude.ts';
import { commentRoutes } from './routes/comments.ts';
import { componentRoutes } from './routes/components.ts';
import { directRoutes } from './routes/direct.ts';
import { documentRoutes } from './routes/documents.ts';
import { editRoutes } from './routes/edits.ts';
import { refusedForKey } from './routes/keyless.ts';
import { pageKeyRoutes } from './routes/pageKey.ts';
import { appRoutes, projectRoutes } from './routes/project.ts';
import { projectImageRoutes } from './routes/projectImage.ts';
import { answer, api, at, mayAct, type Route } from './routes/route.ts';
import { snapshotRoutes } from './routes/snapshots.ts';
import { mcpRoutes } from './routes/stores.ts';
import type { SaveChain } from './saveChain.ts';
import type { SnapshotFiles } from './snapshots.ts';
import type { TrackedEditsFile } from './trackedEdits.ts';

export interface RouteOptions {
  /** What the shell is set up with; to whoever shows no page's key, only which canvas this is. */
  config: (toPage: boolean) => Promise<unknown>;
  /** The project's folder: its images are served to the documents that show them. */
  root: string;
  /** Which component an element is in; null where this canvas doesn't say. */
  components: ComponentReader | null;
  /** Component sheets; null where components are. */
  sheets: ComponentSheets | null;
  /** Whether this canvas has direct class swaps. */
  direct: boolean;
  events: EventStream;
  claude: ClaudeOnCanvas;
  runs: ClaudeRuns;
  /** What the canvas's own pages act with. */
  pageKeys: PageKeys;
  devServer: DevServer;
  savedBoard: BoardFile;
  /** Which boards were tabs' saves, for a tab that missed some. */
  saves: SaveChain;
  trackedEdits: TrackedEditsFile;
  fits: FitsFile;
  drafts: DraftFiles;
  snapshots: SnapshotFiles;
  docs: DocFiles;
  /** The documents kept from Claude, and the copies of them that are before their own card says so. */
  hiddenDocs: () => Set<string>;
  hiddenCopies: HiddenCopies;
  activity: ActivityLog;
  context: () => Promise<ProjectContext>;
  project: () => Promise<ProjectInfo>;
  /** Where the stylesheets declare a token now; null with no project folder. */
  declared: (name: string) => Promise<TokenDeclaration[] | null>;
  /** Pages the project names itself: its sitemap's and its route files'. */
  pages: () => Promise<PageSuggestion[]>;
  /** The stories of a Storybook target; none for any other. */
  stories: () => Promise<StoryList>;
  /** The project's own routes, as its files and code name them: no sitemap, nothing asked of the app. */
  routes: () => Promise<RouteReport & { setting: RouteSetting }>;
  /** What the person says of those routes. */
  routeSetting: Pick<RouteSettingFile, 'change'>;
  mcp: (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
  comments: CommentStore;
  /** What the project leaves out of every copy of a page, as its file has it. */
  privateNow: Pick<PrivateNow, 'refresh' | 'selectors'>;
  edits: EditStore;
  /** Who's using the canvas, for what they do through it. */
  person: Actor;
  shell: Connect.NextHandleFunction;
}

/** Every route on the canvas's port. */
export function routeList(o: RouteOptions): Route[] {
  return [
    at(api('config'), (req, res) => answer(res, o.config(o.pageKeys.holds(req.headers[PAGE_KEY])))),
    at(api('events'), (req, res) => o.events.subscribe(req, res)),
    ...pageKeyRoutes(o),
    ...appRoutes(o),
    ...claudeRoutes(o),
    ...boardRoutes(o),
    ...documentRoutes(o),
    ...projectImageRoutes(o),
    ...projectRoutes(o),
    ...commentRoutes(o),
    ...editRoutes(o),
    ...directRoutes(o),
    ...componentRoutes(o),
    ...snapshotRoutes(o),
    ...mcpRoutes(o),
  ];
}

/** The canvas's port: its API, events and MCP, and the shell UI for anything else under BASE. */
export const canvasRoutes = (o: RouteOptions): http.RequestListener => answering(routeList(o), o.shell, o.pageKeys);

/**
 * Refuse a request its route mustn't answer, whether that was added later or not; whether it was. Only the canvas's own
 * page may act, unless the route says who else. An Origin can be written by any program, a run's included, and a browser
 * sends none with a `GET`, so what there is to read, and what a run could gain by, needs the page's own key as well.
 */
function refusedHere(req: http.IncomingMessage, res: http.ServerResponse, route: Route | undefined, keys: PageKeys) {
  if (!mayAct(req, route)) {
    json(res, { error: 'forbidden' }, 403);
    return true;
  }
  return !!route && refusedForKey(req, res, route, keys);
}

/** Answers with these routes, and with `shell` for anything else under BASE. */
export function answering(routes: Route[], shell: Connect.NextHandleFunction, keys: PageKeys): http.RequestListener {
  return safely((req, res) => {
    // A rebound hostname could read what's here as well as change it: the conversation, the comments, the source's names.
    if (!localHost(req)) return json(res, { error: 'forbidden' }, 403);
    // Every route, including one added later: nothing here is for another site, the app included.
    if (!sameOrigin(req)) return json(res, { error: 'forbidden' }, 403);
    const url = req.url ?? '/';
    if (url === '/__canvas' || !url.startsWith(BASE)) {
      // The app lives on its own port; anything else here goes to the canvas.
      res.writeHead(302, { location: BASE }).end();
      return;
    }
    const path = url.split('?')[0];
    const route = routes.find((r) => r.matches(path, url, req.method));
    if (refusedHere(req, res, route, keys)) return;
    if (route) return route.handle(req, res);
    if (path.startsWith(api(''))) return json(res, { error: 'not found' }, 404);
    return shell(req, res, () => res.writeHead(404).end());
  });
}
