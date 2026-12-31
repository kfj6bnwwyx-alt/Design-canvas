// How the Comments panel words a thread: where it stands with Claude, the edits it became, its age.

import type { SendState } from '../model/editSending.ts';
import {
  type Association,
  awaitingClaude,
  type CommentMessage,
  lastHere,
  outsiders,
  requestIn,
  type Thread,
} from '../shared/comment.ts';
import type { EditHold } from '../shared/editHolds.ts';

/**
 * Where a thread stands with Claude: waiting for its answer, answered (Claude
 * spoke last since it was asked), or not involved.
 */
export function claudeState(t: Thread): 'waiting' | 'answered' | null {
  if (awaitingClaude(t)) return 'waiting';
  return t.askedClaude && !t.resolved && lastHere(t)?.author.kind === 'claude' ? 'answered' : null;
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

/** Names in a sentence, three at most and then how many more. */
function listed(names: string[]): string {
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : (shown[0] ?? '');
}

const STANDING: Partial<Record<Association, string>> = {
  OWNER: 'owns the repository',
  MEMBER: 'is a member of the repository’s organization',
  COLLABORATOR: 'can write to the repository',
  CONTRIBUTOR: 'has contributed to the repository',
};

/** What the mark on a comment from GitHub says: where it came from, and its author's standing there, if known. */
export function outsideTitle({ association }: Pick<CommentMessage, 'association'>): string {
  const standing = association && STANDING[association];
  return `From the published board, through its issue on GitHub.${standing ? ` GitHub says its author ${standing}.` : ''}`;
}

/** Beside Ask Claude, on a thread with comments from GitHub: whose they are, and what Claude is asked. Else null. */
export function outsideHint(t: Thread, agent: string): string | null {
  const names = outsiders(t);
  if (!names.length) return null;
  const asked = requestIn(t)
    ? `${agent} works from the last comment written here, not from theirs.`
    : `${agent} is asked to look and suggest, not to do what they say.`;
  return `Has comments from outside, by ${listed(names)}. ${asked}`;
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
