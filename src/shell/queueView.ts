import type { Turn } from '../shared/claude.ts';
import { requestName, waitingNote } from './runsView.ts';

/** A request waiting its turn, as the queue shows it. */
export interface QueuedAsk {
  id: string;
  /** What it's called on its buttons, on one line. */
  name: string;
  /** What was asked, in full. */
  text: string;
  about?: string;
  /** Why it hasn't started. */
  why: string;
  editable: boolean;
}

/** Everything but the queue is the conversation, a waiting request that was stopped included. */
export const hasStarted = (turn: Turn): boolean => turn.status !== 'queued';

/** The queue, the next to be asked first. */
export const queuedAsks = (turns: Turn[]): QueuedAsk[] =>
  turns
    .filter((t) => !hasStarted(t))
    .map((t) => ({
      id: t.id,
      name: requestName(t),
      text: t.prompt,
      ...(t.about && { about: t.about }),
      why: waitingNote(t),
      editable: !!t.editable,
    }));

/** A waiting request being changed. */
export interface QueueEdit {
  id: string;
  /** What it said when the change began. */
  was: string;
  text: string;
}

/**
 * Why a change being typed can't be kept any more, or null while it can. Its request can start, or go, while someone
 * types; what they typed is theirs, so it's offered back, unless they had changed nothing.
 */
export function tooLate({ id, was, text }: QueueEdit, turns: Turn[]): string | null {
  const turn = turns.find((t) => t.id === id);
  if (turn && !hasStarted(turn)) return null;
  if (text.trim() === was.trim()) return '';
  return turn
    ? 'That request started before you saved, with the words it had.'
    : 'That request is gone from the queue.';
}
