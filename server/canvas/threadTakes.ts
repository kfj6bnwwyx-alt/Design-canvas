// A thread asked of Claude is taken as a sent edit is (editTakes.ts): by whoever starts on it first, the board's run or
// a connected session, so both don't change the source for it. Freed when it stops waiting, when the run ends, after
// ten quiet minutes, or when it's asked again.

import type { CommentActivity } from '../../src/shared/activity.ts';
import { awaitingClaude, type Thread } from '../../src/shared/comment.ts';
import type { EditHolds } from '../../src/shared/editHolds.ts';
import { type EditTakes, isRunTaker, type Taker } from '../editTakes.ts';

export const THREAD_KEY = 'thread:';

/** What the board's turn says when it doesn't start because a session has the thread. */
export const HELD_BY_SESSION = 'A connected session is answering this thread, so nothing was run here.';

/** The same, when it's another run from the board that has it. */
export const HELD_BY_RUN = 'Another request here is already answering this thread, so nothing was run for this one.';

/** A run is about to start on a request: a thread's run takes its thread. Returns why it mustn't run, if so. */
export function claimThread(
  key: string,
  run: Taker,
  takes: EditTakes,
  thread: (id: string) => Thread | undefined,
): string | undefined {
  if (!key.startsWith(THREAD_KEY)) return undefined;
  const t = thread(key.slice(THREAD_KEY.length));
  const held = t && awaitingClaude(t) ? takes.take(t.id, run) : undefined;
  if (!held) return undefined;
  return isRunTaker(held.by.id) ? HELD_BY_RUN : HELD_BY_SESSION;
}

/** What happened to a thread frees it: a new ask is for whoever starts first, one that stops waiting is nobody's. */
export function freeThread(takes: EditTakes, event: CommentActivity, thread: Thread): void {
  if (event === 'asked' || event === 'deleted' || !awaitingClaude(thread)) takes.release(thread.id);
}

/** Why this asker may not act on a waiting thread: someone else has taken it. */
export function threadHeld(takes: EditTakes, t: Thread | undefined, asking: Taker): string | undefined {
  if (!t || !awaitingClaude(t)) return undefined;
  const held = takes.heldFrom(t.id, asking);
  return held && `Thread ${t.id} is being answered by ${held.by.name}: leave it to them, and change nothing for it.`;
}

/** Who has each waiting thread that someone has taken, as the board is told of an edit's (editHolds.ts). */
export function threadHolds(takes: EditTakes, threads: Thread[]): EditHolds {
  const held = takes.holders(threads.filter(awaitingClaude).map((t) => t.id));
  return Object.fromEntries(
    held.map(({ id, by, until }) => [id, { by: isRunTaker(by.id) ? 'run' : 'session', until }]),
  );
}

/** The waiting threads that are now this asker's to answer, and those someone else has. */
export function takeThreads(takes: EditTakes, waiting: Thread[], asking: Taker) {
  const mine: Thread[] = [];
  const taken: { id: string; by: string; since: string }[] = [];
  for (const t of waiting) {
    const held = takes.take(t.id, asking);
    if (held) taken.push({ id: t.id, by: held.by.name, since: new Date(held.since).toISOString() });
    else mine.push(t);
  }
  return { mine, taken };
}
