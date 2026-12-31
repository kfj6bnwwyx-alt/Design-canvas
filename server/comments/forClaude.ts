// The comment threads as Claude gets them: all but those on a document the board hides from it.

import type { CommentAnchor, Thread } from '../../src/shared/comment.ts';
import type { CommentStore } from '../comments.ts';
import { quietThread } from '../privateElement.ts';

export interface ClaudeComments extends Pick<CommentStore, 'list' | 'get' | 'wroteHere' | 'reply' | 'setResolved'> {
  /** What a thread is on as it was recorded: for the canvas to find it by on its page, never to be given to Claude. */
  pinnedTo?: (id: string) => CommentAnchor | undefined;
}

export const isHiddenThread = (t: Pick<Thread, 'anchor'>, hidden: Set<string>): boolean =>
  t.anchor.kind === 'doc' && hidden.has(t.anchor.slug);

export function withoutHiddenThreads(store: ClaudeComments, hidden: () => Set<string>): ClaudeComments {
  const get = (id: string) => {
    const t = store.get(id);
    return t && !isHiddenThread(t, hidden()) ? t : undefined;
  };
  /** Refused in the words for a thread that isn't there, so the two can't be told apart. */
  const known = <T>(id: string, change: () => Promise<T>) =>
    store.get(id) && !get(id) ? Promise.resolve(`No thread with id ${id}.`) : change();
  return {
    list: () => store.list().filter((t) => !isHiddenThread(t, hidden())),
    get,
    wroteHere: (id) => store.wroteHere(id),
    reply: (id, body, who) => known(id, () => store.reply(id, body, who)),
    setResolved: (id, resolved, who) => known(id, () => store.setResolved(id, resolved, who)),
  };
}

/** The threads with what the project leaves out of a page (`.canvas/private.json`) out of what each is on. */
export function withoutPrivate(store: ClaudeComments, leaveOut: () => readonly string[]): ClaudeComments {
  const quiet = (t: Thread) => quietThread(t, leaveOut());
  const said = <T>(result: Thread | T) => (typeof result === 'string' ? result : quiet(result as Thread));
  return {
    list: () => store.list().map(quiet),
    get: (id) => {
      const t = store.get(id);
      return t && quiet(t);
    },
    pinnedTo: (id) => store.get(id)?.anchor,
    wroteHere: (id) => store.wroteHere(id),
    reply: (id, body, who) => store.reply(id, body, who).then(said),
    setResolved: (id, resolved, who) => store.setResolved(id, resolved, who).then(said),
  };
}
