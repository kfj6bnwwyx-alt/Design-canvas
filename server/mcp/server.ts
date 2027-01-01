import { McpServer, type RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AddHeadingRequest } from '../../src/model/headingRequest.ts';
import type { Actor } from '../../src/shared/activity.ts';
import type { AgentStatus } from '../../src/shared/agentStatus.ts';
import type { BoardNotes } from '../../src/shared/boardNotes.ts';
import type { OptionComponent } from '../../src/shared/componentOptions.ts';
import type { ElementAsked, Owner } from '../../src/shared/components.ts';
import type { ProjectContext } from '../../src/shared/context.ts';
import type { DrawLineRequest, RemoveLineRequest } from '../../src/shared/lineCommands.ts';
import type { NamedThing } from '../../src/shared/names.ts';
import type { AddNoteRequest } from '../../src/shared/noteCommands.ts';
import type { Proposal, ScreenRequest } from '../../src/shared/proposal.ts';
import type { ArrangeRequest, RemoveScreensRequest } from '../../src/shared/screenCommands.ts';
import type { Story } from '../../src/shared/stories.ts';
import type { Suggestion } from '../../src/shared/suggestion.ts';
import type { ActivityLog } from '../activity.ts';
import { CLAUDE } from '../activity.ts';
import type { RunApprovals } from '../claude/approvals.ts';
import { APPROVAL_TOOL } from '../claude/command.ts';
import { type Look, servedToLook } from '../claude/lookOnly.ts';
import type { Refusable } from '../claudeOnCanvas.ts';
import type { ClaudeComments } from '../comments/forClaude.ts';
import type { EditPictures } from '../editPictures.ts';
import type { EditStore } from '../edits.ts';
import type { Taker } from '../editTakes.ts';
import { quietEvent } from '../privateElement.ts';
import { registerApprovalTool } from './approvalTool.ts';
import { registerBoardTools } from './boardTools.ts';
import { registerCommentTools } from './commentTools.ts';
import { type ListComponents, registerComponentTools } from './componentTools.ts';
import { type DocOptions, registerDocTools } from './docTools.ts';
import { type DraftOptions, registerDraftTools } from './draftTools.ts';
import { OUTSIDE, registerEditTools, type SentPictures } from './editTools.ts';
import { INSTRUCTIONS, LOOK_INSTRUCTIONS } from './instructions.ts';
import { registerResources } from './resources.ts';
import { registerStoryTools } from './storyTools.ts';

export interface McpOptions {
  /** Who writes on the board through these tools; Claude unless a run of another agent is underway. */
  who?: () => Actor;
  /** Who is asking, so a sent edit goes to one of them (editTakes.ts). */
  taker?: Taker;
  /** The shell's current names for screens and elements, for resolve_name. */
  names?: () => NamedThing[];
  /** What the project leaves out of what Claude is given of a page (`.canvas/private.json`), as it stands. */
  leaveOut?: () => readonly string[];
  /** The notes and lines on the board, for get_board_notes; null until a canvas tab has reported them. */
  boardNotes?: () => BoardNotes | null;
  /** Show a variant in the canvas; returns why it couldn't, or null. */
  propose?: (p: Proposal) => Promise<Refusable>;
  /** Put a screen on the open canvas's board; returns why it couldn't, or null. */
  addScreen?: (r: ScreenRequest) => Promise<Refusable>;
  /** Take screens off the open canvas's board; returns why it couldn't, or null. */
  removeScreens?: (r: RemoveScreensRequest) => Promise<string | null>;
  /** Lay out the open canvas's board; returns why it couldn't, or null. */
  arrangeScreens?: (r: ArrangeRequest) => string | null;
  /** Draw a line on the open canvas's board; says the line's id, or why it couldn't. */
  drawLine?: (r: DrawLineRequest) => Promise<Refusable>;
  /** Take a line off the open canvas's board; returns why it couldn't, or null. */
  removeLine?: (r: RemoveLineRequest) => Promise<Refusable>;
  /** Put a note on the open canvas's board; says the note's id, or why it couldn't. */
  addNote?: (r: AddNoteRequest) => Promise<Refusable>;
  /** Put a heading on the open canvas's board; says the heading's id, or why it couldn't. */
  addHeading?: (r: AddHeadingRequest) => Promise<Refusable>;
  /** Which component an element is in, for an edit's context; absent where the canvas doesn't say. */
  owner?: (el: ElementAsked) => Promise<Owner>;
  /** The project's components, for list_components; absent where the canvas doesn't say. */
  components?: ListComponents;
  /** The stories a Storybook target lists; none when the app isn't one (stories.ts). */
  stories?: () => Promise<Story[]>;
  /** Whether the app answers for a page. */
  pageExists?: (page: string) => Promise<boolean>;
  /** Whether the app answers every path with a success (a single-page app), so `pageExists` can't tell a missing page. */
  catchAll?: () => Promise<boolean>;
  /** The pages the project's sitemap, route files and router name, which `promote_draft` checks a page against when the app is a catch-all. */
  routes?: DraftOptions['routes'];
  /** Why a run may not have this page loaded from a deployed site (knownPages.ts); it may load any where this is missing. */
  whyNotKnown?: (page: string) => Promise<string | null>;
  /** Preview suggested edits for a thread in the canvas; returns why it couldn't, or null. */
  suggest?: (s: Suggestion) => Promise<Refusable>;
  /** Show what Claude is doing; null clears it. */
  setStatus?: (status: AgentStatus | null) => void;
  /** A PNG of a page of the app at a device size, loaded logged out, and the address it ended at (a path on the app, or another site's address) when a redirect moved it. */
  screenshot?: (
    page: string,
    device: string | undefined,
    fullPage: boolean,
    /** Wear the edits waiting in the canvas; `note` says what about them (waitingEdits.ts). */
    edits: boolean,
  ) => Promise<{ png: Buffer; endedAt?: string; note?: string | null }>;
  /**
   * A PNG of the screen's last-seen snapshot, taken from the person's own signed-in browser (`as_seen`): a saved copy,
   * so nothing is loaded and no cookie is needed. A string says why there is none.
   */
  seen?: (
    page: string,
    device: string | undefined,
    fullPage: boolean,
    edits: boolean,
  ) => Promise<
    { png: Buffer; takenAt: number; width: number; wanted: number; fresh?: boolean; note?: string | null } | string
  >;
  activity?: ActivityLog;
  comments?: ClaudeComments;
  /** The documents kept from Claude, whose comments the activity log isn't to repeat. */
  hiddenDocs?: () => Set<string>;
  /** Screens that aren't in the app yet. */
  drafts?: Pick<DraftOptions, 'drafts' | 'promote' | 'snapshots' | 'boardPages' | 'noApp' | 'readPage' | 'fresh'>;
  /** Documents in .canvas/docs/, and which of them the board keeps from Claude. */
  docs?: Pick<DocOptions, 'docs' | 'hidden' | 'place' | 'cardCount'>;
  /** Pictures of the elements edits are about, by edit id, when the canvas could take them. */
  pictures?: Pick<EditPictures, 'get' | 'has'> & SentPictures;
  /** Set only for a run the canvas started, while it's going: its permission tool. */
  approvals?: RunApprovals;
  /** Makes a file the canvas would write for a run that run's own; false when another run has it. Only for a run. */
  claim?: (file: string) => boolean;
  /** The component this run was asked for options of. */
  component?: OptionComponent;
  /** Set for a run that was asked only to look: it's served what reads, and answers in that one thread. */
  look?: Look;
  /** It says it's a run the canvas started, going or not: it may not load a page with a query or hash. */
  run?: boolean;
}

/** From here on the server takes only the tools a run that looks may have; the rest are as if they weren't there. */
function serveOnlyLooking(server: McpServer) {
  const register = server.registerTool.bind(server) as (name: string, ...rest: unknown[]) => RegisteredTool;
  const onlyThose = (name: string, ...rest: unknown[]) => {
    const tool = register(name, ...rest);
    if (!servedToLook(name) && name !== APPROVAL_TOOL) tool.remove();
    return tool;
  };
  server.registerTool = onlyThose as McpServer['registerTool'];
}

/** A fresh MCP server over the shared edit store (the transport is stateless: one per request). */
export function createMcpServer(
  store: EditStore,
  context: () => Promise<ProjectContext>,
  opts: McpOptions = {},
): McpServer {
  const {
    names = () => [],
    boardNotes = () => null,
    propose = async () => 'Proposals are not available.',
    addScreen = async () => 'Adding screens is not available.',
    removeScreens = async () => 'Removing screens is not available.',
    arrangeScreens = () => 'Arranging screens is not available.',
    drawLine = async () => 'Drawing lines is not available.',
    removeLine = async () => 'Removing lines is not available.',
    addNote = async () => 'Adding notes is not available.',
    addHeading = async () => 'Adding headings is not available.',
    pageExists = async () => true,
    catchAll = async () => false,
    stories = async () => [],
    owner,
    routes,
    suggest = async () => 'Suggestions are not available.',
    setStatus = () => {},
    screenshot,
    seen,
    activity,
    comments,
    hiddenDocs = () => new Set<string>(),
    drafts,
    docs,
    approvals,
    run = !!approvals,
    pictures,
    claim = () => true,
    component,
    look,
    who = () => CLAUDE,
    taker = OUTSIDE,
  } = opts;
  // Held only for a run: a connected session has whatever its own person allows it.
  const whyNotKnown = (run && opts.whyNotKnown) || (async () => null);
  const server = new McpServer(
    { name: 'canvas', version: '0.4.7' },
    // Logging is the permission tool's keep-alive.
    { instructions: look ? LOOK_INSTRUCTIONS : INSTRUCTIONS, ...(approvals && { capabilities: { logging: {} } }) },
  );
  if (look) serveOnlyLooking(server);
  registerEditTools(server, store, comments, setStatus, who, { pictures, taker, leaveOut: opts.leaveOut });
  registerBoardTools(server, store, {
    names,
    boardNotes,
    propose,
    addScreen,
    removeScreens,
    arrangeScreens,
    drawLine,
    removeLine,
    addNote,
    addHeading,
    pageExists,
    catchAll,
    stories,
    routes,
    whyNotKnown,
    setStatus,
    screenshot,
    seen,
    run,
  });
  registerStoryTools(server, stories, run);
  if (opts.components) registerComponentTools(server, opts.components);
  if (drafts)
    registerDraftTools(server, {
      ...drafts,
      addScreen,
      catchAll,
      routes,
      whyNotKnown,
      names,
      setStatus,
      run,
      claim,
      component,
    });
  if (docs) registerDocTools(server, { ...docs, setStatus });
  if (comments) registerCommentTools(server, comments, suggest, setStatus, who, { takes: store.takes, taker, look });
  if (approvals) registerApprovalTool(server, approvals);
  const shown = activity && {
    recent: (n: number) =>
      activity
        .recent(n)
        .filter((e) => !(e.doc && hiddenDocs().has(e.doc)))
        .map((e) => quietEvent(e, opts.leaveOut?.())),
  };
  registerResources(server, store, context, shown, pictures, stories, owner, opts.leaveOut);
  return server;
}
