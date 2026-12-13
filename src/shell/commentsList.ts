/** Whether the first list of threads has come from the server. */
export type CommentsLoad = 'loading' | 'failed' | 'ready';

export type CommentsListSays =
  /** Nothing has come yet: say so rather than claim the list is empty. */
  | 'loading'
  /** The list couldn't be fetched: it may well hold threads. */
  | 'failed'
  | 'empty'
  | 'none-open'
  | 'none-resolved'
  | 'threads';

/**
 * What the comments list says: its threads, or why there are none. Only a list
 * that arrived can be called empty; one that is loading or failed says that.
 */
export function commentsListSays(
  load: CommentsLoad,
  counts: { all: number; shown: number },
  show: 'open' | 'resolved',
): CommentsListSays {
  if (counts.all === 0 && load !== 'ready') return load;
  if (counts.shown > 0) return 'threads';
  if (counts.all === 0) return 'empty';
  return show === 'resolved' ? 'none-resolved' : 'none-open';
}
