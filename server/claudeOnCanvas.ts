import { type AgentStatus, parseAgentStatus } from '../src/shared/agentStatus.ts';
import { type BoardNotes, parseBoardNotes } from '../src/shared/boardNotes.ts';
import { type NamedThing, parseNames, resolveName } from '../src/shared/names.ts';
import type { ShellOutcome } from '../src/shared/outcome.ts';
import type { Proposal, ScreenRequest } from '../src/shared/proposal.ts';
import type { Suggestion } from '../src/shared/suggestion.ts';
import type { EventStream } from './events.ts';
import { ShellOutcomes } from './shellOutcomes.ts';

/** Why it wasn't even tried; or else what the canvas said came of it, null if it never said. */
export type Refusable = string | ShellOutcome | null;

/** What the shell's saved board holds (`MAX_FRAMES` in src/shell/board.ts). */
const MAX_SCREENS = 50;

/** Claude's status fades after this long with no activity from it. */
const STATUS_FADE = 60_000;

const pageOf = (path: string) => path.split('#')[0];

/**
 * What Claude and the open canvas know about each other. The shell reports the names and notes on its board, and
 * what Claude asks for goes to the shell over `events`. Each request returns why it couldn't be done, or null.
 */
export class ClaudeOnCanvas {
  // The shell's current names for screens and elements, for resolve_name.
  private currentNames: NamedThing[] = [];
  // The notes and lines on the board, for get_board_notes; null until a canvas tab has reported them.
  private notes: BoardNotes | null = null;
  private currentStatus: AgentStatus | null = null;
  private statusFade: NodeJS.Timeout | undefined;

  readonly outcomes: ShellOutcomes;

  constructor(
    private readonly events: EventStream,
    patience?: number,
  ) {
    this.outcomes = new ShellOutcomes(patience);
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
  private ask(event: string, request: object): Promise<ShellOutcome | null> {
    const { requestId, outcome } = this.outcomes.start();
    this.events.send(event, { ...request, requestId });
    return outcome;
  }

  /** A variant Claude proposes goes to the open canvas, which builds it. */
  readonly propose = async (p: Proposal): Promise<Refusable> => {
    if (!this.events.listeners) return 'The canvas is not open in a browser, so there is nowhere to show a variant.';
    // The screen must exist: by copied name, or a page an ordinary screen shows.
    const { screens } = this;
    const byName = 'match' in resolveName(screens, p.screen);
    const byPath = p.screen.startsWith('/') && screens.some((n) => pageOf(n.page) === pageOf(p.screen));
    if (screens.length && !byName && !byPath) {
      const list = screens.map((n) => n.name).join('; ');
      return `No screen called "${p.screen}". Screens: ${list}. Use one of these names, or a page one of them shows.`;
    }
    return this.ask('propose-variant', p);
  };

  /** Edits Claude suggests for a thread preview in the open canvas, on a screen showing the thread's page. */
  readonly suggest = async (s: Suggestion): Promise<Refusable> => {
    if (!this.events.listeners) return 'The canvas is not open in a browser, so there is nowhere to preview edits.';
    const shown = this.screens.some((n) => pageOf(n.page) === pageOf(s.page));
    if (this.currentNames.length && !shown) {
      return `No screen shows ${s.page}. Ask the user to open it in the canvas, or change the source and reply.`;
    }
    return this.ask('suggest-edits', s);
  };

  /** A screen Claude asks for goes on the open canvas's board. */
  readonly addScreen = (r: ScreenRequest): string | null => {
    if (!this.events.listeners) return 'The canvas is not open in a browser, so there is no board to add a screen to.';
    if (this.screens.length >= MAX_SCREENS) {
      return `The board already has ${MAX_SCREENS} screens; ask the user to remove some first.`;
    }
    this.events.send('add-screen', r);
    return null;
  };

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
