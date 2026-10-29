// The activity log (docs/plan-comments.md "Activity log"): one event per change
// of an edit's state or a comment thread, with who did it. Kept in
// .canvas/activity.jsonl.

export type Actor = { kind: 'person' | 'claude' | 'canvas'; name: string };

export type EditActivity = 'sent' | 'applied' | 'verified' | 'failed' | 'withdrawn';
export type CommentActivity =
  | 'commented'
  | 'replied'
  | 'resolved'
  | 'reopened'
  | 'moved'
  | 'deleted'
  | 'asked'
  | 'unasked';
export type ActivityKind = EditActivity | CommentActivity;

export interface ActivityEvent {
  /** ISO time. */
  at: string;
  who: Actor;
  event: ActivityKind;
  /** The edit id, for an edit's events. */
  edit?: string;
  /** The thread id, for a comment's events. */
  thread?: string;
  page: string;
  selector: string;
  /** The element's text, to recognise it in a list. */
  text: string;
  /** The variant it came from, when one was chosen. */
  variant?: string;
  /** The changes, e.g. `padding-top py-3 → pt-3.5; font-size text-sm → text-base`. */
  changes: string;
  /** Claude's note (applied), or the reason (failed). */
  detail?: string;
}

/** One line for an event, e.g. `Claude applied: padding-top py-3 → pt-3.5`. */
export function describeEvent(e: ActivityEvent): string {
  const who = e.who.kind === 'claude' ? 'Claude' : e.who.kind === 'canvas' ? 'The canvas' : e.who.name;
  if (e.thread) return `${who} ${COMMENT_VERBS[e.event as CommentActivity] ?? e.event}`;
  return `${who} ${e.event}: ${e.changes}`;
}

const COMMENT_VERBS: Record<CommentActivity, string> = {
  commented: 'commented',
  replied: 'replied',
  resolved: 'resolved a thread',
  reopened: 'reopened a thread',
  moved: 'pinned a thread somewhere new',
  deleted: 'deleted a thread',
  asked: 'asked Claude about a thread',
  unasked: 'stopped asking Claude about a thread',
};
