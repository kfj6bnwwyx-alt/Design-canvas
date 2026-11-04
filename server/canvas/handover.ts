import type { Actor, CommentActivity } from '../../src/shared/activity.ts';
import { awaitingClaude, type Thread } from '../../src/shared/comment.ts';
import { mentionsClaude } from '../../src/shared/mentions.ts';
import { CANVAS } from '../activity.ts';
import { APPLY_EDITS, answerThread } from '../claude/prompt.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import type { CommentStore } from '../comments.ts';
import { type EditStore, threadVerified } from '../edits.ts';
import { warnIfFailed } from '../warn.ts';

/** Where work people hand to Claude from the board goes, for it to start on. */
export type HandOver = Pick<ClaudeRuns, 'ask'>;

/** Being asked, not everything that happens to a thread that's waiting: deleting one isn't a request. */
export const asksClaude = (event: CommentActivity, who: Actor, body?: string): boolean =>
  who.kind === 'person' && (event === 'asked' || (!!body && mentionsClaude(body)));

const THREAD_KEY = 'thread:';

/** Start Claude on a thread that asks it. Only one request per thread waits at a time. */
export function handOverThread(claude: HandOver, event: CommentActivity, thread: Thread, who: Actor, body?: string) {
  if (asksClaude(event, who, body)) claude.ask(answerThread(thread), `${THREAD_KEY}${thread.id}`);
}

/**
 * A run on a thread is over, stopped or failed or done without answering. If the thread is still waiting nothing is
 * working on it, so it stops saying so, and asking again starts a run.
 */
export function releaseThread(key: string, comments: CommentStore) {
  if (!key.startsWith(THREAD_KEY)) return;
  const thread = comments.get(key.slice(THREAD_KEY.length));
  if (thread && awaitingClaude(thread)) {
    comments.ask(thread.id, false, CANVAS).catch(warnIfFailed('taking back a thread nothing is working on'));
  }
}

/** Start Claude on what a person sent, once for the send however many edits it held. */
export function handOverEdits(claude: HandOver, who: Actor) {
  if (who.kind === 'person') claude.ask(APPLY_EDITS, 'edits');
}

/** A thread's request is done once every edit it became is verified: the canvas resolves it. */
export function resolveIfVerified(id: string, edits: Pick<EditStore, 'list'>, comments: CommentStore) {
  if (!threadVerified(edits.list(), id)) return;
  const thread = comments.get(id);
  if (thread && !thread.resolved) {
    comments.setResolved(thread.id, true, CANVAS).catch(warnIfFailed('resolving a verified thread'));
  }
}
