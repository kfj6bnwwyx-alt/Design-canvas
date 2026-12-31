// What the edits list's Send button says.

import { needsSending } from '../model/editSending.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { Edit } from '../shared/edit.ts';
import { isWritten } from './directSwaps.ts';

export function sendLabel(edits: TrackedEdit[], sent: Record<string, Edit>, held: Set<string>, agent: string): string {
  const toSend = needsSending(edits, sent, held).length;
  if (toSend) return `Send ${toSend === 1 ? '1 edit' : `${toSend} edits`} to ${agent}`;
  if (edits.some((t) => held.has(t.edit.id))) return 'Pick a version to send';
  // Every one written by the canvas itself: none went to an agent.
  return edits.every((t) => isWritten(sent[t.edit.id])) ? 'Nothing to send' : 'All edits sent';
}

/** The line above Claude's message box. */
export const readyText = (toSend: number): string => (toSend === 1 ? '1 edit ready' : `${toSend} edits ready`);
