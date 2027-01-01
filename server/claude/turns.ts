import {
  type AskRequest,
  isOpenTurn,
  type RefusedCommand,
  type Turn,
  type TurnPart,
  type TurnStatus,
} from '../../src/shared/claude.ts';
import type { RanWith } from '../../src/shared/runChoice.ts';
import type { RunCost } from '../../src/shared/runCost.ts';
import { aboutTarget } from './prompt.ts';
import { describeTool, failedLine, type StreamEvent } from './stream.ts';

/** How much of the conversation the panel keeps. */
const MAX_TURNS = 40;

export const isWaiting = (t: Turn) => t.status === 'queued';

export const isRunning = (turns: Turn[], id: string) => turns.some((t) => t.id === id && t.status === 'running');

/** Add a turn, letting go of the oldest finished ones past the limit. What's still to do stays, whatever its age. */
export function withTurn(turns: Turn[], turn: Turn): Turn[] {
  const all = [...turns, turn];
  let over = all.length - MAX_TURNS;
  return all.filter((t) => isOpenTurn(t) || over-- <= 0);
}

export const withChange = (turns: Turn[], id: string, change: (t: Turn) => Turn) =>
  turns.map((t) => (t.id === id ? change(t) : t));

/** The turn for a request, waiting its go. */
export function newTurn(id: string, request: AskRequest): Turn {
  const about = aboutTarget(request.target);
  const made = request.make ?? request.using ?? request.sheet ?? request.component;
  return {
    id,
    prompt: request.prompt,
    ...(request.title && { title: request.title }),
    ...(about && { about }),
    ...(request.target && { page: request.target.page }),
    ...(request.target?.element && { selector: request.target.element.selector }),
    ...(made && { making: made.key }),
    ...(request.thread?.look && { look: true as const }),
    status: 'queued',
    parts: [],
  };
}

/** The turn with this known of what its run runs with. */
export const ranWith =
  (known: RanWith) =>
  (t: Turn): Turn => ({ ...t, ran: { ...t.ran, ...known } });

/** A running turn once its run has ended; any other has already been settled, by being stopped. */
export function ended(t: Turn, status: TurnStatus, detail: string, cost?: RunCost): Turn {
  if (t.status !== 'running') return t;
  const settled = { ...t, status, ...(cost && { cost }) };
  return { ...settled, ...(status === 'failed' && { error: detail.slice(0, 2000) || 'Claude stopped.' }) };
}

/** A reply's text arrives in pieces, which join up until something else comes between them. */
function withText(parts: TurnPart[], text: string): TurnPart[] {
  const last = parts.at(-1);
  return last?.kind === 'text'
    ? [...parts.slice(0, -1), { kind: 'text', text: last.text + text }]
    : [...parts, { kind: 'text', text }];
}

type ReplyEvent = Extract<StreamEvent, { type: 'text' | 'tool' | 'tool-result' }>;

/** The turn with something said in it that didn't come from the run. */
export const withSaid =
  (text: string) =>
  (t: Turn): Turn => ({ ...t, parts: withText(t.parts, text) });

/** Tools a run has called and not heard back from, with the line each will get: until then nothing has happened. */
export type ToolsUnderway = Map<string, string>;

/** The turn with a line of its own in it. */
export const withLine =
  (text: string) =>
  (t: Turn): Turn => ({ ...t, parts: [...t.parts, { kind: 'tool', text }] });

/** As many refused commands as one turn shows, so that a run can't fill the conversation with them. */
const MAX_REFUSED = 5;

const isRefused = (part: Turn['parts'][number]) => part.kind === 'refused';

/** The turn with a command that couldn't be let run, once however often it was asked for. */
export const withRefused =
  (refused: RefusedCommand) =>
  (t: Turn): Turn => {
    const shown = t.parts.filter(isRefused);
    const isNew = shown.length < MAX_REFUSED && !shown.some((p) => p.text === refused.text);
    return isNew ? { ...t, parts: [...t.parts, refused] } : t;
  };

/** What a piece of a reply adds to its turn, and the status line it gives; null if nothing to show. */
export function fromReply(
  event: ReplyEvent,
  underway: ToolsUnderway,
): { change?: (t: Turn) => Turn; status?: string } | null {
  if (event.type === 'text') return { change: (t) => ({ ...t, parts: withText(t.parts, event.text) }) };
  if (event.type === 'tool') {
    const text = describeTool(event.name, event.input);
    if (!text) return null;
    underway.set(event.id, text);
    return { status: text };
  }
  const line = underway.get(event.id);
  if (!line) return null;
  underway.delete(event.id);
  return { change: withLine(event.failed ? failedLine(line, event.exited) : line) };
}
