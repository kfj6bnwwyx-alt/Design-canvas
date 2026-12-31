import { parseBoard } from '../../src/model/boardParse.ts';
import { editPagesFor, NO_ROUTES } from '../../src/model/editPages.ts';
import { parseSavedEdits } from '../../src/model/savedEditsParse.ts';
import type { Actor } from '../../src/shared/activity.ts';
import type { ElementAsked, Owner } from '../../src/shared/components.ts';
import type { ProjectContext } from '../../src/shared/context.ts';
import { deviceByName } from '../../src/shared/devices.ts';
import { draftSlug } from '../../src/shared/drafts.ts';
import { nothingTaken } from '../../src/shared/privateSelectors.ts';
import { knownFrom } from '../../src/shared/routeSetting.ts';
import type { Story } from '../../src/shared/stories.ts';
import type { AppAddress } from '../appAddress.ts';
import type { AskedPaths } from '../askedPaths.ts';
import { answersEveryPath } from '../catchAll.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import type { ClaudeOnCanvas } from '../claudeOnCanvas.ts';
import { withoutHiddenThreads, withoutPrivate } from '../comments/forClaude.ts';
import type { CommentStore } from '../comments.ts';
import type { RouteReport } from '../detect/routes.ts';
import { docCardCount } from '../documents.ts';
import { type DraftFiles, pageServed, promoteDraft } from '../drafts.ts';
import type { ListComponents } from '../mcp/componentTools.ts';
import { whyNotKnown } from '../mcp/knownPages.ts';
import { coveredNote, endedPath, fieldsNote, whyNoSavedCopy } from '../mcp/shotNotes.ts';
import { dressFor, wearNote } from '../mcp/waitingEdits.ts';
import { mcpHandler } from '../mcp.ts';
import { learnNamed } from '../namedPaths.ts';
import { readAppPage } from '../pageFetch.ts';
import { NotCovered } from '../privateCover.ts';
import { quietBoardNotes, quietName } from '../privateElement.ts';
import { maskedPage, withoutScripts } from '../privateHtml.ts';
import type { PrivateNow } from '../privateNow.ts';
import { sharedScreenBrowser, takeElementPicture, takeSavedPicture, takeScreenshot } from '../screenshot.ts';
import { disarmedSnapshot, type SnapshotFiles } from '../snapshots.ts';
import type { VisitorCookie } from '../visitor.ts';
import type { Stores } from './stores.ts';

interface PromoteWiring {
  drafts: DraftFiles;
  claude: ClaudeOnCanvas;
  comments: CommentStore;
  person: Actor;
  /** The app, checked where it's reached now: another port, if its dev server came up there. */
  target: AppAddress;
  noApp?: boolean;
}

/** Swapping a draft for the page built from it. */
const promoter =
  ({ drafts, claude, comments, person, target, noApp }: PromoteWiring) =>
  (slug: string, page: string) =>
    promoteDraft(
      {
        drafts,
        canvasOpen: claude.canvasOpen,
        pageServed: async (p) => !noApp && (await pageServed(target.live, p)),
        moveThreads: (from, to) => comments.movePage(from, to, person),
        swapPage: claude.swapPage,
      },
      slug,
      page,
    );

interface McpWiring extends Omit<PromoteWiring, 'comments'> {
  stores: Stores;
  /** Last-seen pages, which an option for one element is made from. */
  snapshots: SnapshotFiles;
  /** What the project leaves out of what Claude is given of a page. */
  leftOut: Pick<PrivateNow, 'selectors' | 'refresh'>;
  context: () => Promise<ProjectContext>;
  runs: ClaudeRuns;
  /** The app's and drafts' ports, known once they're listening. */
  appPort: () => number;
  draftPort: () => number;
  /** A review's headers, sent when a page is asked of the site. */
  pageHeaders?: Record<string, string>;
  /** What a site elsewhere has asked for by its own pages (askedPaths.ts); absent for an app on this machine. */
  asked?: AskedPaths;
  /** What the browser taking pictures carries for a site on another machine, so it sees it signed out. */
  visitor?: VisitorCookie;
  /** A run may only load the pages the board shows or the project names: the target is a deployed site (knownPages.ts). */
  onlyKnownPages?: boolean;
  /** Which component an element is in; absent where this canvas doesn't say. */
  owner?: (el: ElementAsked) => Promise<Owner>;
  /** The project's components, for list_components; absent where this canvas doesn't say. */
  components?: ListComponents;
  /** The stories a Storybook target lists (stories.ts). */
  stories: () => Promise<Story[]>;
  /** What the project's sitemap, route files and router name. */
  routes: () => Promise<RouteReport>;
  /** Which addresses are one page for edits, as the board has it (`GET api/routes`). */
  editRoutes: () => Promise<unknown>;
}

/** What Claude reaches over MCP. */
export function mcpEndpoint({
  stores,
  snapshots,
  leftOut: named,
  context,
  runs,
  appPort,
  draftPort,
  routes,
  stories,
  owner,
  components,
  editRoutes,
  pageHeaders,
  asked,
  visitor,
  onlyKnownPages,
  ...promote
}: McpWiring) {
  const { edits, activity, comments } = stores;
  const { claude, drafts } = promote;
  // A picture of each edited element, taken after the send through the app's own origin, as a screenshot is.
  const browser = sharedScreenBrowser();
  // What the project names is covered in a picture as what the page marks is; a list that can't be read stops them all.
  const leftOut = async () => {
    const { selectors, problem } = await snapshots.privateSetting();
    if (problem) throw new NotCovered(nothingTaken(problem));
    return { visitor, leaveOut: selectors };
  };
  stores.pictures.setTaker(async (page, selector) =>
    takeElementPicture(
      browser,
      `http://localhost:${draftSlug(page) ? draftPort() : appPort()}${page}`,
      selector,
      await leftOut(),
    ),
  );
  // The edits a picture of `page` wears, from what the canvas has saved.
  const dressOf = async (page: string) => {
    await stores.trackedEdits.refresh();
    const tracked = parseSavedEdits(stores.trackedEdits.get());
    // The routes are read only for an edit they could matter to.
    const pages = tracked.length ? editPagesFor(knownFrom(await editRoutes().catch(() => null))) : NO_ROUTES;
    return dressFor(tracked, (id) => edits.get(id), page, pages);
  };
  // What the board shows now: the open canvas's own report, or the saved board with no canvas open.
  const boardPages = () => {
    const screens = claude.canvasOpen() ? claude.names().filter((n) => n.kind === 'screen') : [];
    if (screens.length) return screens.map((n) => n.page);
    return parseBoard(stores.savedBoard.get())?.frames.map((f) => f.path) ?? [];
  };
  const answer = mcpHandler(
    edits,
    context,
    {
      pictures: stores.pictures,
      names: () => claude.names().map((n) => quietName(n, named.selectors())),
      setStatus: claude.setStatus,
      // Through the app's own origin and proxy, so it sees what a screen sees, and safe mode still applies.
      screenshot: async (page, device, fullPage, wear) => {
        const origin = `http://localhost:${draftSlug(page) ? draftPort() : appPort()}`;
        const dress = await dressOf(page);
        const { png, endedAt, notFound, covered, fields } = await takeScreenshot(
          `${origin}${page}`,
          deviceByName(device),
          fullPage,
          wear ? dress : undefined,
          await leftOut(),
        );
        const note =
          [wearNote(dress, wear, notFound), coveredNote(covered), fieldsNote(fields)].filter(Boolean).join(' ') || null;
        return { png, endedAt: endedPath(endedAt, origin) ?? undefined, note };
      },
      seen: async (page, device, fullPage, wear) => {
        const wanted = deviceByName(device).width;
        const refused = whyNoSavedCopy(page, !!promote.noApp, snapshots.on);
        if (refused) return refused;
        // An open live screen is asked for a fresh one first, so the picture isn't up to a minute and a half old.
        const fresh = await claude.freshSnapshot(page, wanted).catch(() => false);
        const kept = await snapshots.lastSeen(page, wanted);
        if (!kept)
          return `There is no snapshot of ${page} yet. Open it on the canvas while the app runs, then try again.`;
        const dress = await dressOf(page);
        const { png, notFound } = await takeSavedPicture(
          disarmedSnapshot(kept.html),
          deviceByName(device),
          fullPage,
          wear ? dress : undefined,
        );
        const note = wearNote(dress, wear, notFound);
        return { png, takenAt: kept.info.takenAt, width: kept.info.width, wanted, fresh, note };
      },
      addScreen: claude.addScreen,
      removeScreens: claude.removeScreens,
      arrangeScreens: claude.arrangeScreens,
      drawLine: claude.drawLine,
      removeLine: claude.removeLine,
      addNote: claude.addNote,
      addHeading: claude.addHeading,
      pageExists: async (page) => !promote.noApp && pageServed(promote.target.live, page),
      catchAll: async () => !promote.noApp && answersEveryPath(promote.target.live),
      routes,
      stories,
      owner,
      components,
      whyNotKnown: onlyKnownPages ? whyNotKnown({ boardPages, routes }) : undefined,
      boardNotes: () => quietBoardNotes(claude.boardNotes(), named.selectors()),
      leaveOut: named.selectors,
      propose: claude.propose,
      suggest: claude.suggest,
      activity,
      hiddenDocs: stores.hiddenDocs,
      comments: withoutPrivate(withoutHiddenThreads(comments, stores.hiddenDocs), named.selectors),
      who: runs.who,
      drafts: {
        drafts,
        snapshots,
        boardPages,
        noApp: !!promote.noApp,
        fresh: claude.freshSnapshot,
        readPage: async (page) => {
          const onRead = asked && learnNamed(asked, pageHeaders);
          const read = await readAppPage({ base: promote.target.live, headers: pageHeaders, onRead }, page);
          // A draft made of it is a copy of the page, which Claude reads, as its snapshot is.
          return 'html' in read
            ? { ...read, html: maskedPage(withoutScripts(read.html), (await leftOut()).leaveOut).html }
            : read;
        },
        promote: promoter({ ...promote, comments }),
      },
      // The saved board says which documents are kept from Claude; one with no card on it isn't.
      docs: {
        docs: stores.docs,
        hidden: stores.hiddenDocs,
        place: (placement) => claude.docCards.place(placement),
        cardCount: () => docCardCount(stores.savedBoard.get()),
      },
    },
    runs,
  );
  return async (...asked: Parameters<typeof answer>) => {
    await named.refresh();
    return answer(...asked);
  };
}
