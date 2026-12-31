// The comments on a document as the open document says them: how many, and who a new one can mention.

import type { Doc } from '../model/board.ts';
import type { CommentAnchor, Thread } from '../shared/comment.ts';
import { CLAUDE_NAME } from '../shared/mentions.ts';
import { plural } from '../shared/text.ts';

export const isOnDoc = (t: Thread, slug: string): boolean => t.anchor.kind === 'doc' && t.anchor.slug === slug;

/** The open threads on a document, as the Comments tab counts them. */
export const openOnDoc = (threads: Thread[], slug: string): number =>
  threads.filter((t) => !t.resolved && isOnDoc(t, slug)).length;

/** Whether a comment there would be on a document hidden from AI. */
export const isOnHiddenDoc = (anchor: CommentAnchor, docs: Pick<Doc, 'slug' | 'hiddenFromAI'>[]): boolean =>
  anchor.kind === 'doc' && docs.some((d) => d.slug === anchor.slug && d.hiddenFromAI);

/** `1 comment`, `3 comments`. */
export const countLabel = (count: number): string => plural(count, 'comment');

/** Who a comment on the document can mention: not Claude when it's hidden from AI, as it can't be asked about it. */
export const namesFor = (card: Pick<Doc, 'hiddenFromAI'>, names: string[]): string[] =>
  card.hiddenFromAI ? names.filter((n) => n !== CLAUDE_NAME) : names;

/** Asked before an open document closes with a comment typed and not posted. */
export const UNPOSTED_CONFIRM = 'Your comment isn’t posted yet, so closing the document loses it. Close anyway?';
