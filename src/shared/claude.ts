// Claude inside the canvas: what people ask for from the board, and how a run looks while it happens.

export const MAX_PROMPT = 10_000;
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 5;
export const DEFAULT_OPTIONS = 3;

/** What a request is about: a screen, or one element in it. */
export interface AskTarget {
  page: string;
  device: string;
  /** What the screen is called on the board. */
  name: string;
  element?: { selector: string; text: string; html: string };
}

export interface AskRequest {
  prompt: string;
  /** Make the change, or draw several options to choose between. */
  mode: 'change' | 'explore';
  /** How many options, when exploring. */
  count?: number;
  target?: AskTarget;
}

export type TurnStatus = 'queued' | 'running' | 'done' | 'failed' | 'stopped';

/** One piece of a reply: what Claude says, or something it did. */
export interface TurnPart {
  kind: 'text' | 'tool';
  text: string;
}

export interface Turn {
  id: string;
  /** What was asked, as the person wrote it. */
  prompt: string;
  /** The screen or element it was about. */
  about?: string;
  /** The page it was about, for showing the work there. */
  page?: string;
  status: TurnStatus;
  parts: TurnPart[];
  error?: string;
}

/** Something Claude wants to do that needs a yes first. */
export interface Approval {
  id: string;
  tool: string;
  /** What it would touch or run. */
  detail: string;
}

export interface ClaudeState {
  /** Why Claude can't run here, or null when it can. */
  unavailable: string | null;
  turns: Turn[];
  approvals: Approval[];
}

export const NO_CLAUDE: ClaudeState = { unavailable: 'Connecting…', turns: [], approvals: [] };

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

function parseTarget(v: unknown): AskTarget | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const t = v as Record<string, unknown>;
  const page = text(t.page, 2048);
  if (!page.startsWith('/')) return undefined;
  const el = t.element as Record<string, unknown> | null | undefined;
  const selector = text(el?.selector, 1000);
  return {
    page,
    device: text(t.device, 20),
    name: text(t.name, 200),
    ...(selector && { element: { selector, text: text(el?.text, 500), html: text(el?.html, 4000) } }),
  };
}

/** A request from untrusted JSON (the shell's POST), or null. */
export function parseAskRequest(data: unknown): AskRequest | null {
  if (typeof data !== 'object' || data === null) return null;
  const a = data as Record<string, unknown>;
  const prompt = text(a.prompt, MAX_PROMPT).trim();
  if (!prompt) return null;
  const target = parseTarget(a.target);
  if (a.mode !== 'explore') return { prompt, mode: 'change', ...(target && { target }) };
  const count = typeof a.count === 'number' ? Math.round(a.count) : DEFAULT_OPTIONS;
  return {
    prompt,
    mode: 'explore',
    count: Math.min(MAX_OPTIONS, Math.max(MIN_OPTIONS, count)),
    ...(target && { target }),
  };
}

/** A state from untrusted JSON (a server event), or the empty one. */
export function parseClaudeState(data: unknown): ClaudeState {
  const s = (data ?? {}) as Partial<ClaudeState>;
  return {
    unavailable: typeof s.unavailable === 'string' ? s.unavailable : null,
    turns: Array.isArray(s.turns) ? s.turns : [],
    approvals: Array.isArray(s.approvals) ? s.approvals : [],
  };
}
