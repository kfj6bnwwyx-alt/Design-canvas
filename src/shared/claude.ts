import { type ComponentRequest, parseComponentRequest } from './componentOptions.ts';
import { parseSheetAsk, type SheetRequest, sheetAsked } from './componentSheet.ts';
import { askedHeight } from './frameHeight.ts';
import { isObject } from './guards.ts';
import { type MakeRequest, parseMake, parseUse, type UseRequest } from './makeComponent.ts';
import { isPath } from './paths.ts';
import { parseRecordedUnder, type RecordedUnder } from './privateSelectors.ts';
import { parseQuestions, type Question } from './question.ts';
import { parseRanWith, type RanWith, type RunChoice } from './runChoice.ts';
import { parseCost, type RunCost } from './runCost.ts';

// Claude inside the canvas: what people ask for from the board, and how a run looks while it happens.

const MAX_PROMPT = 10_000;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 5;
export const DEFAULT_OPTIONS = 3;

/** What a request is about: a screen, or one element in it. */
export interface AskTarget {
  page: string;
  device: string;
  /** Set when the screen keeps a height of its own, in px. */
  height?: number;
  /** What the screen is called on the board. */
  name: string;
  element?: { selector: string; text: string; html: string } & RecordedUnder;
}

export interface AskRequest {
  prompt: string;
  /** Make the change, or draw several options to choose between. */
  mode: 'change' | 'explore';
  /** How many options, when exploring. */
  count?: number;
  target?: AskTarget;
  /** The comment thread this came from. Only the server sets it: a POST can't. */
  thread?: ThreadContext;
  /** The option someone picked, to build. Its name and page come off the board, so the prompt treats them as material. */
  pick?: { name: string; page: string };
  /** A component to make, as the form asked for it. */
  make?: MakeRequest;
  /** A component sheet to make. A POST gives only what of: its title and examples are the server's to say. */
  sheet?: SheetRequest;
  /** A component there is already, to use for the target's element: its places are looked at as a made one's are. */
  using?: UseRequest;
  /** The component the options are of, or the one picked is. A POST gives its id: what it's called and where it is are the server's to say. */
  component?: ComponentRequest;
  /** What to call it when its prompt isn't a person's words. Only the server sets it: a POST can't. */
  title?: string;
  /** It's to apply the edits that were sent, whichever they are when it starts. Only the server sets it: a POST can't. */
  edits?: true;
  /** The model and effort to run it with, as the person chose. Read apart from the rest (`parseRunChoice`), which refuses what it doesn't know. */
  run?: RunChoice;
}

/** A comment thread as a request sees it: the prompt is the message that asked, and these came before it. */
export interface ThreadContext {
  id: string;
  earlier: ThreadMessage[];
  /** The document it's on, by slug, when it's on a whole document. */
  doc?: string;
  /** Where it's pinned was read from an issue, which its author could have written anything in. */
  fromIssue?: true;
  /**
   * Nobody here asked for anything in particular: someone outside spoke last, so the prompt is the canvas's own words,
   * to look at the thread and suggest, and nothing in the thread is the request.
   */
  look?: true;
}

export interface ThreadMessage {
  who: string;
  body: string;
  /** Pulled from an issue: `who` is a login, and the text is never the request. */
  outside?: true;
}

export type TurnStatus = 'queued' | 'running' | 'done' | 'failed' | 'stopped';

/**
 * Why a request is waiting where more than one may run at once: another is on its page, on its document, applying edits
 * or about the whole project, or this one is about the whole project; two are going already; or one ahead of it goes
 * first.
 */
export const WAITS = ['page', 'document', 'edits', 'project', 'whole', 'full', 'behind'] as const;
export type WaitReason = (typeof WAITS)[number];

/** Why a command was refused with nobody asked: a yes couldn't have made it work here. */
export const REFUSED = ['packages', 'git', 'network'] as const;
export type Refused = (typeof REFUSED)[number];

/** A command refused so, for the person to run themselves if they want it. */
export interface RefusedCommand {
  kind: 'refused';
  /** The agent's command, with what doesn't show in it written out; or, with `copy`, the canvas's own (plainCommand.ts). */
  text: string;
  /** It's one plain command, made again by the canvas from what it knows, so it can be offered to copy. */
  copy?: true;
  /** There was more of it than is shown. */
  cut?: true;
  /** The folder it was to run in, where that isn't the project's top one. */
  in?: string;
  why: Refused;
  /** What it was for, in the agent's own words. */
  says?: string;
}

/** One piece of a reply: what Claude says, something it did, or a command it couldn't be let run. */
export type TurnPart = { kind: 'text' | 'tool'; text: string } | RefusedCommand;

export interface Turn {
  id: string;
  /** What was asked, as the person wrote it. */
  prompt: string;
  /** What it's called, when `prompt` is the canvas's own words: "3 edits on /pricing". */
  title?: string;
  /** The screen or element it was about. */
  about?: string;
  /** The page it was about, for showing the work there. */
  page?: string;
  /** The element on that page, when it was about one. */
  selector?: string;
  /** The key of the component or the sheet it makes, or of the options it's about (`MakeRequest.key`, `SheetAsk.key`, `ComponentRequest.key`), so the tab that asked knows when to look at the pages. */
  making?: string;
  /** Its run started beside another, so it's no part of the conversation before it. */
  beside?: boolean;
  /** It was asked only to look, so it may change nothing (server/claude/lookOnly.ts). */
  look?: true;
  /** Why it's still waiting, worked out as it's told; missing where only one runs at a time. Never saved. */
  waits?: WaitReason;
  /** Its words are the person's own and it's still waiting, so they can change them. Worked out as it's told. Never saved. */
  editable?: true;
  status: TurnStatus;
  parts: TurnPart[];
  error?: string;
  /** What its run took, once that's over; missing for one that never ran. */
  cost?: RunCost;
  /** What its run ran with, where that's known. */
  ran?: RanWith;
}

/** What a yes "for this run" says it covers when it's for every shell command (`Approval.forRun`). */
export const COMMAND_SCOPE = 'any command';

/** Claude Code's name for a command of a run's wanting to connect somewhere: a yes is for every command, any port of that host. */
export const NETWORK_TOOL = 'SandboxNetworkAccess';

/** One of the canvas's own lines on a card, and what the agent named that it is about, which is drawn apart from it. */
export interface CardNote {
  text: string;
  value?: string;
}

/** Something Claude wants to do that needs a yes first. */
export interface Approval {
  id: string;
  /** The turn whose run asks, by id. */
  turn: string;
  tool: string;
  /** What it would touch or run. */
  detail: string;
  /**
   * What a yes for the rest of this run would cover, in words, when it can be given at all: a kind of change in one folder
   * of the project, or `COMMAND_SCOPE` where commands run in a sandbox and no other run is going; never a fetch or
   * anything touching the network.
   * Missing means this yes is for this one.
   */
  forRun?: string;
  /** What else the canvas has to say of it, a line each: where it runs, what it would reach, what a yes means. */
  notes?: CardNote[];
  /** Why, in the agent's own words, which nothing here vouches for. */
  says?: string;
  /** What Claude asks the person, when it's a question rather than something it wants to do: answered, not allowed. */
  questions?: Question[];
}

/** The agents the canvas knows how to start. Claude's the one it's built around, and the default. */
const AGENT_IDS = ['claude', 'codex', 'devin'] as const;
export type AgentId = (typeof AGENT_IDS)[number];
export const isAgentId = (v: unknown): v is AgentId => AGENT_IDS.some((id) => id === v);

interface AgentChoice {
  id: AgentId;
  name: string;
}

const CLAUDE_CHOICE: AgentChoice = { id: 'claude', name: 'Claude' };

export interface ClaudeState {
  /** Why the chosen agent can't run here, or null when it can. */
  unavailable: string | null;
  turns: Turn[];
  approvals: Approval[];
  /** Something the person should know about the conversation, such as an earlier one that couldn't be read. */
  notice: string | null;
  /** Who's chosen. */
  agent: AgentId;
  /** Who can be, on this machine. */
  agents: AgentChoice[];
}

/** The chosen agent's name, for what the shell says. */
export const agentName = ({ agent, agents }: Pick<ClaudeState, 'agent' | 'agents'>): string =>
  agents.find((a) => a.id === agent)?.name ?? CLAUDE_CHOICE.name;

/** Asked for, and not over yet. */
export const isOpenTurn = (t: Pick<Turn, 'status'>) => t.status === 'queued' || t.status === 'running';

export const NO_CLAUDE: ClaudeState = {
  unavailable: 'Connecting…',
  turns: [],
  approvals: [],
  notice: null,
  agent: 'claude',
  agents: [CLAUDE_CHOICE],
};

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

function parseTarget(v: unknown): AskTarget | undefined {
  if (!isObject(v)) return undefined;
  const t = v;
  const page = t.page;
  if (!isPath(page)) return undefined;
  const el = t.element as Record<string, unknown> | null | undefined;
  const selector = text(el?.selector, 1000);
  const height = askedHeight(t.height);
  return {
    page,
    device: text(t.device, 20),
    ...(height !== undefined && { height }),
    name: text(t.name, 200),
    ...(selector && {
      element: { selector, text: text(el?.text, 500), html: text(el?.html, 4000), ...parseRecordedUnder(el ?? {}) },
    }),
  };
}

function parsePick(v: unknown): AskRequest['pick'] {
  return isObject(v) && isPath(v.page) ? { name: text(v.name, 200), page: v.page } : undefined;
}

/** What someone asks for, from untrusted JSON; empty when there's nothing in it. */
export const parsePrompt = (v: unknown): string => text(v, MAX_PROMPT).trim();

/** A change, an option to build, or options to draw. */
function plainRequest(prompt: string, a: Record<string, unknown>, target: AskTarget | undefined): AskRequest {
  if (a.mode !== 'explore') {
    const pick = parsePick(a.pick);
    return { prompt, mode: 'change', ...(target && { target }), ...(pick && { pick }) };
  }
  const count = typeof a.count === 'number' ? Math.round(a.count) : DEFAULT_OPTIONS;
  return {
    prompt,
    mode: 'explore',
    count: Math.min(MAX_OPTIONS, Math.max(MIN_OPTIONS, count)),
    ...(target && { target }),
  };
}

/** The same about a component: options are drawn of a screen, and one is built from the draft that was picked. */
function componentRequest(asked: AskRequest, data: unknown): AskRequest | null {
  const component = parseComponentRequest(data);
  const from = asked.mode === 'explore' ? asked.target : asked.pick;
  return component && from ? { ...asked, component } : null;
}

/** A request from untrusted JSON (the shell's POST), or null. */
export function parseAskRequest(data: unknown): AskRequest | null {
  if (!isObject(data)) return null;
  const a = data;
  const prompt = parsePrompt(a.prompt);
  if (!prompt) return null;
  const target = parseTarget(a.target);
  if (a.make !== undefined) {
    // Never taken for a plain request: it would ask Claude for something nobody asked.
    const make = parseMake(a.make);
    return make && { prompt, mode: 'change', make };
  }
  if (a.sheet !== undefined) {
    const asked = parseSheetAsk(a.sheet);
    return asked && { prompt, mode: 'change', sheet: sheetAsked(asked) };
  }
  if (a.using !== undefined) {
    const using = parseUse(a.using);
    return using && target?.element ? { prompt, mode: 'change', target, using } : null;
  }
  if (a.component !== undefined) {
    return componentRequest(plainRequest(prompt, a, target), a.component);
  }
  return plainRequest(prompt, a, target);
}

const STATUSES: readonly TurnStatus[] = ['queued', 'running', 'done', 'failed', 'stopped'];
const isText = (v: unknown): v is string => typeof v === 'string';

function parsePart(v: unknown): TurnPart | null {
  if (!isObject(v) || !isText(v.text)) return null;
  if (v.kind === 'text' || v.kind === 'tool') return { kind: v.kind, text: v.text };
  const why = REFUSED.find((w) => w === v.why);
  return v.kind === 'refused' && why
    ? {
        kind: 'refused',
        text: v.text,
        why,
        ...(v.copy === true && { copy: true }),
        ...(v.cut === true && { cut: true }),
        ...(isText(v.in) && { in: v.in }),
        ...(isText(v.says) && v.says && { says: v.says }),
      }
    : null;
}

function parseNote(v: unknown): CardNote | null {
  if (!isObject(v) || !isText(v.text)) return null;
  return { text: v.text, ...(isText(v.value) && { value: v.value }) };
}

const waitsOf = (v: unknown): Pick<Turn, 'waits'> => {
  const waits = WAITS.find((w) => w === v);
  return waits ? { waits } : {};
};

function parseTurn(v: unknown): Turn | null {
  if (!isObject(v) || !isText(v.id) || !isText(v.prompt)) return null;
  const status = STATUSES.find((s) => s === v.status);
  if (!status) return null;
  const cost = parseCost(v.cost);
  const ran = parseRanWith(v.ran);
  return {
    id: v.id,
    prompt: v.prompt,
    ...(isText(v.title) && { title: v.title }),
    ...(isText(v.about) && { about: v.about }),
    ...(isText(v.page) && { page: v.page }),
    ...(isText(v.selector) && { selector: v.selector }),
    ...(isText(v.making) && { making: v.making }),
    ...(v.beside === true && { beside: true }),
    ...(v.look === true && { look: true as const }),
    ...waitsOf(v.waits),
    ...(v.editable === true && { editable: true as const }),
    status,
    parts: Array.isArray(v.parts) ? v.parts.map(parsePart).filter((p) => p !== null) : [],
    ...(isText(v.error) && { error: v.error }),
    ...(cost && { cost }),
    ...(ran && { ran }),
  };
}

/** The turns in untrusted JSON (a file, a server event), leaving out anything that isn't one. */
export function parseTurns(data: unknown): Turn[] {
  return Array.isArray(data) ? data.map(parseTurn).filter((t) => t !== null) : [];
}

function parseApproval(v: unknown): Approval | null {
  if (!isObject(v) || !isText(v.id) || !isText(v.tool) || !isText(v.detail)) return null;
  const turn = isText(v.turn) ? v.turn : '';
  const questions = v.questions === undefined ? undefined : parseQuestions(v.questions);
  // One that can't be read whole is left out: shown as something to allow, a yes would mean nothing.
  if (questions === null) return null;
  return {
    id: v.id,
    turn,
    tool: v.tool,
    detail: v.detail,
    ...(isText(v.forRun) && v.forRun && { forRun: v.forRun }),
    ...(Array.isArray(v.notes) && { notes: v.notes.map(parseNote).filter((n) => n !== null) }),
    ...(isText(v.says) && v.says && { says: v.says }),
    ...(questions && { questions }),
  };
}

function parseChoice(v: unknown): AgentChoice | null {
  return isObject(v) && isAgentId(v.id) && isText(v.name) ? { id: v.id, name: v.name } : null;
}

function parseChoices(v: unknown): AgentChoice[] {
  const choices = Array.isArray(v) ? v.map(parseChoice).filter((c) => c !== null) : [];
  return choices.length ? choices : [CLAUDE_CHOICE];
}

/** A state from untrusted JSON (a server event), or the empty one. */
export function parseClaudeState(data: unknown): ClaudeState {
  const s = isObject(data) ? data : {};
  return {
    unavailable: isText(s.unavailable) ? s.unavailable : null,
    turns: parseTurns(s.turns),
    approvals: Array.isArray(s.approvals) ? s.approvals.map(parseApproval).filter((a) => a !== null) : [],
    notice: isText(s.notice) ? s.notice : null,
    agent: isAgentId(s.agent) ? s.agent : 'claude',
    agents: parseChoices(s.agents),
  };
}
