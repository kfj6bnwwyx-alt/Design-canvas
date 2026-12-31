// How the Comments panel words a thread: where it stands with Claude, the edits it became, its age.

import type { SendState } from '../model/editSending.ts';
import { awaitingClaude, type Thread } from '../shared/comment.ts';
import type { EditHold } from '../shared/editHolds.ts';

/**
 * Where a thread stands with Claude: waiting for its answer, answered (Claude
 * spoke last since it was asked), or not involved.
 */
export function claudeState(t: Thread): 'waiting' | 'answered' | null {
  if (awaitingClaude(t)) return 'waiting';
  const last = t.messages[t.messages.length - 1];
  return t.askedClaude && !t.resolved && last.author.kind === 'claude' ? 'answered' : null;
}

const LINKED_LABEL: Record<SendState, string> = {
  unsent: 'not sent',
  changed: 'changed since sent',
  pending: 'waiting for',
  applied: 'checking',
  verified: 'verified',
  failed: 'failed',
};

/**
 * The edits a thread became, as one line: "2 edits from this thread: 1 verified,
 * 1 not sent". Empty when it has none.
 */
export function linkedSummary(states: SendState[], agent = 'Claude'): string {
  if (!states.length) return '';
  const counts = new Map<SendState, number>();
  for (const s of states) counts.set(s, (counts.get(s) ?? 0) + 1);
  const parts = [...counts].map(([s, n]) => `${n} ${LINKED_LABEL[s]}${s === 'pending' ? ` ${agent}` : ''}`);
  const what = states.length === 1 ? '1 edit' : `${states.length} edits`;
  return `${what} from this thread: ${parts.join(', ')}`;
}

/** "now", "5m", "3h", then the date: how long ago, as a thread list shows it. */
export function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  return new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** What a waiting thread says: that it waits, or who has it. */
export const waitingText = (hold: EditHold | undefined, agent: string): string => {
  if (!hold) return `Waiting for ${agent}`;
  return hold.by === 'run'
    ? `Being answered by ${agent}’s run from the board`
    : 'Being answered by a connected session';
};

/** Under it: what picks it up, or what to do about who has it. */
export const waitingHint = (hold: EditHold | undefined, agent: string): string => {
  if (!hold) return `${agent} picks it up with your edits.`;
  return hold.by === 'run'
    ? 'The Claude panel shows what it is doing.'
    : 'If it has gone quiet, stop asking and ask again.';
};
