import { type AgentStatus, parseAgentStatus } from '../src/shared/agentStatus.ts';
import { type BoardNotes, parseBoardNotes } from '../src/shared/boardNotes.ts';
import type { AddHeadingRequest } from '../src/shared/headingCommands.ts';
import type { DrawLineRequest, RemoveLineRequest } from '../src/shared/lineCommands.ts';
import { type NamedThing, parseNames, resolveName } from '../src/shared/names.ts';
import type { AddNoteRequest } from '../src/shared/noteCommands.ts';
import type { ShellOutcome } from '../src/shared/outcome.ts';
import { samePage } from '../src/shared/paths.ts';
import type { Proposal, ScreenRequest } from '../src/shared/proposal.ts';
import type { ArrangeRequest, RemoveScreensRequest } from '../src/shared/screenCommands.ts';
import type { Suggestion } from '../src/shared/suggestion.ts';
import type { DocCardQueue } from './docCardQueue.ts';
import { DocPlacements } from './docPlacements.ts';
import type { EventStream } from './events.ts';
import { whyBoardFull } from './mcp/boardFull.ts';
import { ShellOutcomes } from './shellOutcomes.ts';

/** Why it wasn't even tried; or else what the canvas said came of it, null if it never said. */
export type Refusable = string | ShellOutcome | null;

/** Claude's status fades after this long with no activity from it. */
const STATUS_FADE = 60_000;

/**
 * What Claude and the open canvas know about each other. The shell reports the names and notes on its board, and
 * what Claude asks for goes to the shell over `events`. Each request returns why it couldn't be done, or null.
 */
const NOT_OPEN = 'The canvas is not open in a browser, so there is no board to change. Ask the user to open it.';
/** How long to wait for the open canvas to report a change. */
const BOARD_SETTLE = 1500;
const BOARD_POLL = 50;

/** How long a picture waits for a live screen's fresh snapshot before it takes the kept one: the screen's own bound is 3 s. */
export const FRESH_SNAPSHOT_WAIT = 4000;

export class ClaudeOnCanvas {
  // The shell's current names for screens and elements, for resolve_name.
  private currentNames: NamedThing[] = [];
  // The notes and lines on the board, for get_board_notes; null until a canvas tab has reported them.
  private notes: BoardNotes | null = null;
  private currentStatus: AgentStatus | null = null;
  private statusFade: NodeJS.Timeout | undefined;

  readonly outcomes: ShellOutcomes;
  /** Cards for the documents Claude makes, on the open board or the next one. */
  readonly docCards: DocPlacements;

  constructor(
    private readonly events: EventStream,
    patience?: number,
    docQueue?: DocCardQueue,
  ) {
    this.outcomes = new ShellOutcomes(patience, (tab) => events.hasTab(tab));
    this.docCards = new DocPlacements(events, docQueue);
  }

  private get screens() {
    return this.currentNames.filter((n) => n.kind === 'screen');
  }

  readonly names = () => this.currentNames;
  readonly boardNotes = () => this.notes;
  readonly status = () => this.currentStatus;

  reportNames(body: unknown): number {
    this.currentNames = parseNames(body);
    return this.currentNames.length;
  }

  reportBoard(body: unknown): BoardNotes {
    this.notes = parseBoardNotes(body);
    return this.notes;
  }

  /** Send a request to the open canvas, and wait for what came of it. */
  private ask(event: string, request: object, patience?: number): Promise<ShellOutcome | null> {
    const { requestId, outcome } = this.outcomes.start(patience);
    this.events.send(event, { ...request, requestId });
    return outcome;
  }

  /** A variant Claude proposes goes to the open canvas, which builds it. */
  readonly propose = async (p: Proposal): Promise<Refusable> => {
    if (!this.events.listeners) return 'The canvas is not open in a browser, so there is nowhere to show a variant.';
    // The screen must exist: by copied name, or a page an ordinary screen shows.
    const { screens } = this;
    const byName = 'match' in resolveName(screens, p.screen);
    const byPath = p.screen.startsWith('/') && screens.some((n) => samePage(n.page, p.screen));
    if (screens.length && !byName && !byPath) {
      const list = screens.map((n) => n.name).join('; ');
      return `No screen called "${p.screen}". Screens: ${list}. Use one of these names, or a page one of them shows.`;
    }
    return this.ask('propose-variant', p);
  };

  /** Edits Claude suggests for a thread preview in the open canvas, on a screen showing the thread's page. */
  readonly suggest = async (s: Suggestion): Promise<Refusable> => {
    if (!this.events.listeners) return 'The canvas is not open in a browser, so there is nowhere to preview edits.';
    const shown = this.screens.some((n) => samePage(n.page, s.page));
    if (this.currentNames.length && !shown) {
      return `No screen shows ${s.page}. Ask the user to open it in the canvas, or change the source and reply.`;
    }
    return this.ask('suggest-edits', s);
  };

  /** A screen Claude asks for goes on the open canvas's board. */
  readonly addScreen = async (r: ScreenRequest): Promise<Refusable> => {
    if (!this.events.listeners) return NOT_OPEN;
    const full = whyBoardFull(this.screens, r);
    if (full) return full;
    // The canvas says whether it added the screen or already had it.
    const said = await this.ask('add-screen', r);
    if (said?.error) return said.error;
    // So that a list_screens straight after has it, where its page sent it if it moved.
    const device = r.device ?? 'Laptop';
    const shown = said?.movedTo?.page ?? r.page;
    await this.until(() => this.screens.some((n) => samePage(n.page, shown) && n.device === device));
    return said;
  };

  /** Screens Claude asks to take off the board, unless someone has signed them off. */
  readonly removeScreens = async (r: RemoveScreensRequest): Promise<string | null> => {
    if (!this.events.listeners) return NOT_OPEN;
    const matches = (n: NamedThing) => samePage(n.page, r.page) && (!r.device || n.device === r.device);
    const found = this.screens.filter(matches);
    if (!found.length) return `No screen shows ${r.page}${r.device ? ` at ${r.device}` : ''}. See list_screens.`;
    if (found.some((n) => n.ready)) return 'Someone marked that screen ready for dev. Ask the user before removing it.';
    if (found.length >= this.screens.length) return "That's every screen on the board, and it has to keep one.";
    this.events.send('remove-screens', r);
    await this.until(() => !this.screens.some(matches));
    return null;
  };

  /** A line Claude draws goes on the open canvas's board, which finds the things and elements its ends name. */
  readonly drawLine = async (r: DrawLineRequest): Promise<Refusable> => {
    if (!this.events.listeners) return NOT_OPEN;
    return this.ask('draw-line', r);
  };

  /** A line Claude takes off the board. */
  readonly removeLine = async (r: RemoveLineRequest): Promise<Refusable> => {
    if (!this.events.listeners) return NOT_OPEN;
    return this.ask('remove-line', r);
  };

  /** A note Claude adds goes on the open canvas's board, in free space. */
  readonly addNote = async (r: AddNoteRequest): Promise<Refusable> => {
    if (!this.events.listeners) return NOT_OPEN;
    return this.ask('add-note', r);
  };

  /**
   * Ask a live screen of `page` at `width` to take a snapshot now, so a picture of what it last saw is a moment old and
   * not up to a minute and a half. True when one was kept; false when there is no open canvas, no live screen to ask, or
   * it was slow (a bound shorter than the other requests': the picture is waited for).
   */
  readonly freshSnapshot = async (page: string, width: number): Promise<boolean> => {
    if (!this.events.listeners) return false;
    const said = await this.ask('snapshot-now', { page, width }, FRESH_SNAPSHOT_WAIT);
    return !!said && !said.error;
  };

  /** A heading Claude adds goes on the open canvas's board, in free space. */
  readonly addHeading = async (r: AddHeadingRequest): Promise<Refusable> => {
    if (!this.events.listeners) return NOT_OPEN;
    return this.ask('add-heading', r);
  };

  /** Lay the board's screens out to be looked at. */
  readonly arrangeScreens = (r: ArrangeRequest): string | null => {
    if (!this.events.listeners) return NOT_OPEN;
    this.events.send('arrange-screens', r);
    return null;
  };

  /** Wait for the open canvas to report a change, but not for long: it may be slow, and the change will still come. */
  private async until(done: () => boolean) {
    const giveUp = Date.now() + BOARD_SETTLE;
    while (!done() && Date.now() < giveUp) await new Promise((r) => setTimeout(r, BOARD_POLL));
  }

  /** Screens showing a draft show `page` instead, on the open canvas. */
  readonly swapPage = (from: string, to: string) => this.events.send('swap-page', { from, to });

  readonly canvasOpen = () => this.events.listeners > 0;

  /** What Claude is doing: shown on the canvas, and gone a minute after it last did something. */
  readonly setStatus = (status: AgentStatus | null) => {
    this.currentStatus = parseAgentStatus(status);
    this.events.send('agent', this.currentStatus);
    clearTimeout(this.statusFade);
    if (this.currentStatus) this.statusFade = setTimeout(() => this.setStatus(null), STATUS_FADE).unref();
  };
}
