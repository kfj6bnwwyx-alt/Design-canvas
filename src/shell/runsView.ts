import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { Turn, WaitReason } from '../shared/claude.ts';

/** What a request is called where people read it, on one line: what they asked, or what the canvas calls it. */
export const requestName = (turn: Turn): string => (turn.title ?? turn.prompt).replace(/\s+/g, ' ').trim();

export const runningTurns = (turns: Turn[]): Turn[] => turns.filter((t) => t.status === 'running');

/** One of the runs going together, as the strip, the status line and the markers show it. */
export interface RunRow {
  id: string;
  /** Its place among them, from 1: the number on its marker. */
  number: number;
  about: string;
  /** What it last said it's doing. */
  status: AgentStatus | null;
}

/** The runs going together; none with only one, which the panel and the board show as they always have. */
export function runRows(turns: Turn[], sayings: AgentSaying[]): RunRow[] {
  const running = runningTurns(turns);
  if (running.length < 2) return [];
  return running.map((turn, i) => ({
    id: turn.id,
    number: i + 1,
    about: requestName(turn),
    status: sayings.find((s) => s.turn === turn.id) ?? null,
  }));
}

const WAITING: Record<WaitReason, string> = {
  page: 'Waiting: a run is on this page',
  document: 'Waiting: a run is on this document',
  edits: 'Waiting: a run is applying edits',
  project: 'Waiting: the run going is about the whole project',
  whole: 'Waiting: it is about the whole project, so it runs by itself',
  full: 'Waiting: two runs are going',
  behind: 'Waiting: a request before it goes first',
};

/** What a waiting request says. */
export const waitingNote = (turn: Pick<Turn, 'waits'>): string =>
  turn.waits ? WAITING[turn.waits] : 'Waiting for the last request to finish';
