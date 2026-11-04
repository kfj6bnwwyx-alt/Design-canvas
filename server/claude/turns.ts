import type { AskRequest, Turn, TurnPart, TurnStatus } from '../../src/shared/claude.ts';
import { aboutTarget } from './prompt.ts';
import { describeTool, type StreamEvent } from './stream.ts';

/** How much of the conversation the panel keeps. */
const MAX_TURNS = 40;

const isOpen = (t: Turn) => t.status === 'queued' || t.status === 'running';

export const nextQueued = (turns: Turn[]) => turns.find((t) => t.status === 'queued');

export const isRunning = (turns: Turn[], id: string) => turns.some((t) => t.id === id && t.status === 'running');

export const withTurn = (turns: Turn[], turn: Turn) => [...turns, turn].slice(-MAX_TURNS);

export const withChange = (turns: Turn[], id: string, change: (t: Turn) => Turn) =>
  turns.map((t) => (t.id === id ? change(t) : t));

export const withOpenStopped = (turns: Turn[]) => turns.map((t): Turn => (isOpen(t) ? { ...t, status: 'stopped' } : t));

/** The turn for a request, waiting its go. */
export function newTurn(id: string, request: AskRequest): Turn {
  const about = aboutTarget(request.target);
  return {
    id,
    prompt: request.prompt,
    ...(about && { about }),
    ...(request.target && { page: request.target.page }),
    ...(request.target?.element && { selector: request.target.element.selector }),
    status: 'queued',
    parts: [],
  };
}

/** A running turn once its run has ended; any other has already been settled, by being stopped. */
export function ended(t: Turn, status: TurnStatus, detail: string): Turn {
  if (t.status !== 'running') return t;
  return { ...t, status, ...(status === 'failed' && { error: detail.slice(0, 2000) || 'Claude stopped.' }) };
}

/** A reply's text arrives in pieces, which join up until something else comes between them. */
function withText(parts: TurnPart[], text: string): TurnPart[] {
  const last = parts.at(-1);
  return last?.kind === 'text'
    ? [...parts.slice(0, -1), { kind: 'text', text: last.text + text }]
    : [...parts, { kind: 'text', text }];
}

type ReplyEvent = Extract<StreamEvent, { type: 'text' | 'tool' }>;

/** What a piece of a reply adds to its turn, and for a tool the status line it gives; null if nothing to show. */
export function fromReply(event: ReplyEvent): { change: (t: Turn) => Turn; status?: string } | null {
  if (event.type === 'text') {
    return { change: (t) => ({ ...t, parts: withText(t.parts, event.text) }) };
  }
  const text = describeTool(event.name, event.input);
  if (!text) return null;
  return { change: (t) => ({ ...t, parts: [...t.parts, { kind: 'tool', text }] }), status: text };
}
