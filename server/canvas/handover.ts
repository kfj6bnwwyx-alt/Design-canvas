import type { Actor, CommentActivity } from '../../src/shared/activity.ts';
import { awaitingClaude, type Thread } from '../../src/shared/comment.ts';
import { draftSlug } from '../../src/shared/drafts.ts';
import { type Edit, isTokenEdit } from '../../src/shared/edit.ts';
import { mentionsClaude } from '../../src/shared/mentions.ts';
import type { RunChoice } from '../../src/shared/runChoice.ts';
import { plural } from '../../src/shared/text.ts';
import { CANVAS } from '../activity.ts';
import { APPLY_EDITS } from '../claude/prompt.ts';
import type { ClaudeRuns } from '../claude/runs.ts';
import { answerThread } from '../claude/threadPrompt.ts';
import type { CommentStore } from '../comments.ts';
import { type EditStore, threadVerified } from '../edits.ts';
import type { EditTakes, Taker } from '../editTakes.ts';
import { warnIfFailed } from '../warn.ts';
import { THREAD_KEY } from './threadTakes.ts';

/** Where work people hand to Claude from the board goes, for it to start on. */
export type HandOver = Pick<ClaudeRuns, 'ask'>;

/** Being asked, not everything that happens to a thread that's waiting: deleting one isn't a request. */
const asksClaude = (event: CommentActivity, who: Actor, body?: string): boolean =>
  who.kind === 'person' && (event === 'asked' || (!!body && mentionsClaude(body)));

/**
 * Start Claude on a thread that asks it. Only one request per thread waits at a time. A thread on a hidden document is
 * never marked as asking, whatever its message mentions.
 */
export function handOverThread(
  claude: HandOver,
  event: CommentActivity,
  thread: Thread,
  who: Actor,
  body?: string,
  run?: RunChoice,
) {
  if (awaitingClaude(thread) && asksClaude(event, who, body))
    claude.ask({ ...answerThread(thread), ...(run && { run }) }, `${THREAD_KEY}${thread.id}`);
}

/**
 * A run on a thread is over, stopped or failed or done without answering. If the thread is still waiting nothing is
 * working on it, so it stops saying so, and asking again starts a run. One somebody else has taken (a connected session,
 * or another run) goes on waiting; without `held` it doesn't matter who has.
 */
export function releaseThread(key: string, comments: CommentStore, held?: { takes: EditTakes; run: Taker }) {
  if (!key.startsWith(THREAD_KEY)) return;
  const id = key.slice(THREAD_KEY.length);
  if (held?.takes.heldFrom(id, held.run)) return;
  const thread = comments.get(id);
  if (thread && awaitingClaude(thread)) {
    comments.ask(thread.id, false, CANVAS).catch(warnIfFailed('taking back a thread nothing is working on'));
  }
}

const pageName = (page: string) => {
  const draft = draftSlug(page);
  return draft ? `the draft ${draft}` : page;
};

/** What a send is called where people read it: "3 edits on /pricing". */
export function sendTitle(edits: Edit[]): string {
  if (!edits.length) return 'Edits you sent';
  const pages = new Set(edits.flatMap((e) => (isTokenEdit(e) ? [] : [e.element.page])));
  const [first] = pages;
  const where = [
    ...(pages.size ? [`on ${pages.size === 1 ? pageName(first) : plural(pages.size, 'page')}`] : []),
    ...(edits.some(isTokenEdit) ? ['to design tokens'] : []),
  ];
  return `${plural(edits.length, 'edit')} ${where.join(' and ')}`;
}

/** Start Claude on what a person sent, once for the send however many edits it held. `free`: those nobody has taken. */
export function handOverEdits(claude: HandOver, who: Actor, free: Edit[], run?: RunChoice) {
  if (who.kind === 'person') claude.ask({ ...APPLY_EDITS, title: sendTitle(free), ...(run && { run }) }, 'edits');
}

/** A thread's request is done once every edit it became is verified: the canvas resolves it. */
export function resolveIfVerified(id: string, edits: Pick<EditStore, 'list'>, comments: CommentStore) {
  if (!threadVerified(edits.list(), id)) return;
  const thread = comments.get(id);
  if (thread && !thread.resolved) {
    comments.setResolved(thread.id, true, CANVAS).catch(warnIfFailed('resolving a verified thread'));
  }
}
