import { isObject } from './guards.ts';
import { isRecordedUnder, type RecordedUnder } from './privateSelectors.ts';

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
/** Someone signed a screen off as ready for dev, or took it back. */
export type ScreenActivity = 'ready' | 'unready';
type ActivityKind = EditActivity | CommentActivity | ScreenActivity;

export interface ActivityEvent extends RecordedUnder {
  /** ISO time. */
  at: string;
  who: Actor;
  event: ActivityKind;
  /** The edit id, for an edit's events. */
  edit?: string;
  /** The thread id, for a comment's events. */
  thread?: string;
  /** The screen's id, for a screen's events (ready for dev). */
  screen?: string;
  /** The document's slug, for a comment on a whole document. */
  doc?: string;
  /** Who was asked, for a thread's `asked` and `unasked`: the agent chosen at the time. Claude when it's missing. */
  agent?: string;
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

const isText = (v: unknown): v is string => typeof v === 'string';
const ACTORS: readonly unknown[] = ['person', 'claude', 'canvas'];

/** An event from a line of the log, which can hold anything; null when it isn't one. */
export function parseActivity(v: unknown): ActivityEvent | null {
  if (!isObject(v) || !isText(v.at) || !isText(v.event) || !isObject(v.who)) return null;
  if (!ACTORS.includes(v.who.kind) || !isText(v.who.name)) return null;
  const fields = [v.page, v.selector, v.text, v.changes];
  const optional = [v.edit, v.thread, v.screen, v.doc, v.agent, v.variant, v.detail];
  if (!isRecordedUnder(v.leftOut) || !fields.every(isText) || !optional.every((o) => o === undefined || isText(o)))
    return null;
  return v as unknown as ActivityEvent;
}

/** One line for an event, e.g. `Claude applied: padding-top py-3 → pt-3.5`. */
export function describeEvent(e: ActivityEvent): string {
  const who = e.who.kind === 'canvas' ? 'The canvas' : e.who.name;
  if (e.thread) return `${who} ${commentVerb(e)}`;
  if (e.screen) return `${who} ${SCREEN_VERBS[e.event as ScreenActivity] ?? e.event}`;
  return `${who} ${e.event}: ${e.changes}`;
}

const SCREEN_VERBS: Record<ScreenActivity, string> = {
  ready: 'marked a screen ready for dev',
  unready: 'took a screen off ready for dev',
};

/** A comment event in words. Asking names the agent that was asked, which is whoever was chosen at the time. */
function commentVerb(e: ActivityEvent): string {
  const agent = e.agent || 'Claude';
  if (e.event === 'asked') return `asked ${agent} about a thread`;
  if (e.event === 'unasked') return `stopped asking ${agent} about a thread`;
  return COMMENT_VERBS[e.event as keyof typeof COMMENT_VERBS] ?? e.event;
}

const COMMENT_VERBS: Record<Exclude<CommentActivity, 'asked' | 'unasked'>, string> = {
  commented: 'commented',
  replied: 'replied',
  resolved: 'resolved a thread',
  reopened: 'reopened a thread',
  moved: 'pinned a thread somewhere new',
  deleted: 'deleted a thread',
};
