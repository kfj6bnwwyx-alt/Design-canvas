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
  return sent.status;
}

/** Edits that need (re)sending: never sent, changed since, or failed; never a version not chosen or not yet picked. */
export function needsSending(
  edits: TrackedEdit[],
  sent: Record<string, Edit>,
  held: Set<string> = new Set(),
): TrackedEdit[] {
  return edits.filter((t) => {
    if (t.notChosen || held.has(t.edit.id)) return false;
    const s = sendState(t, sent[t.edit.id]);
    return s === 'unsent' || s === 'changed' || s === 'failed';
  });
}
