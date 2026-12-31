// Edits on their way to Claude: where each stands, which need sending, and how they read when sent.
import type { Edit, EditStatus } from '../shared/edit.ts';
import type { TrackedEdit } from './edits.ts';

/** The payload: each edit as Claude gets it, named after its variant when it came from one. */
export function toPayload(
  edits: TrackedEdit[],
  variantName: (group: string) => string | undefined = () => undefined,
): Edit[] {
  return edits.map((t) => {
    const name = t.group ? variantName(t.group) : undefined;
    return name ? { ...t.edit, variant: name } : t.edit;
  });
}

/** Where an edit stands with Claude: not sent yet, changed since it was sent, or the server's status. */
export type SendState = 'unsent' | 'changed' | EditStatus;

export function sendState(t: TrackedEdit, sent: Edit | undefined): SendState {
  if (!sent) return 'unsent';
  if (JSON.stringify(sent.changes) !== JSON.stringify(t.edit.changes)) return 'changed';
  // Moved by hand to another element (reanchor.ts): what was sent says the one that's gone.
  if (sent.element?.selector !== t.edit.element?.selector) return 'changed';
  // How far it goes is part of what was asked for.
  if (sent.componentReach?.reach !== t.edit.componentReach?.reach) return 'changed';
  return sent.status;
}

/**
 * Whether the edit is in the source and checked: Claude applied exactly what is on the board and the canvas measured it.
 * A change made since, or a send that is still waiting, makes it `changed` or `pending`, so not this.
 */
export const isVerified = (t: TrackedEdit, sent: Record<string, Edit>): boolean =>
  sendState(t, sent[t.edit.id]) === 'verified';

/** Whether the source has what the edit asks for, checked or about to be: its preview stays off, or it would hide the result. */
export const isInSource = (t: TrackedEdit, sent: Record<string, Edit>): boolean =>
  ['applied', 'verified'].includes(sendState(t, sent[t.edit.id]));

/** Whether what the edit says of its element may still be brought up to date: nobody is at work on it, or done with it. */
export const isOpen = (t: TrackedEdit, sent: Record<string, Edit>): boolean =>
  ['unsent', 'changed', 'failed'].includes(sendState(t, sent[t.edit.id]));

/** Edits that need (re)sending: never sent, changed since, or failed; never a version not chosen or not yet picked. */
export function needsSending(
  edits: TrackedEdit[],
  sent: Record<string, Edit>,
  held: Set<string> = new Set(),
): TrackedEdit[] {
  return edits.filter((t) => !t.notChosen && !held.has(t.edit.id) && isOpen(t, sent));
}
