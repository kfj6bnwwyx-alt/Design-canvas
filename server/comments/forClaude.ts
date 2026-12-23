// The comment threads as Claude gets them: all but those on a document the board hides from it.

import type { Thread } from '../../src/shared/comment.ts';
import type { CommentStore } from '../comments.ts';

export type ClaudeComments = Pick<CommentStore, 'list' | 'get' | 'wroteHere' | 'reply' | 'setResolved'>;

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
