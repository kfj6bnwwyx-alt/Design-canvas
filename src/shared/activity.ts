// The activity log (docs/plan-comments.md "Activity log"): one event per change
// of an edit's state, with who did it. Kept in .canvas/activity.jsonl.

export type Actor = { kind: 'person' | 'claude' | 'canvas'; name: string };

export type ActivityKind = 'sent' | 'applied' | 'verified' | 'failed' | 'withdrawn';

export interface ActivityEvent {
  /** ISO time. */
  at: string;
  who: Actor;
  event: ActivityKind;
  /** The edit id. */
  edit: string;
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
  return `${who} ${e.event === 'sent' ? 'sent' : e.event}: ${e.changes}`;
}
