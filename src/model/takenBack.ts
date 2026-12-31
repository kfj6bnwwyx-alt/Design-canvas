// Undo over an edit that was sent and is still waiting: it is taken back, so Claude isn't left applying what the board
// no longer has. What someone has already taken stays with them, and is said so. Nothing here sends.
import type { Edit } from '../shared/edit.ts';
import type { TrackedEdit } from './edits.ts';
import type { SourceLedger } from './sourceLedger.ts';
import { rebaseUndone } from './undoRebase.ts';

export interface TakenBackNote {
  id: string;
  name: string;
  /** `withdrawn`: Claude no longer has it. `kept`: it was already taken (or applied), so it may land. */
  outcome: 'withdrawn' | 'kept';
  /** The edit as the board had it before the undo, to be put back if what was taken lands. */
  was?: TrackedEdit;
}

const sameChanges = (t: TrackedEdit, e: Edit) => JSON.stringify(t.edit.changes) === JSON.stringify(e.changes);

/**
 * The waiting edits an undo leaves behind: one it takes off the board, or one that was waiting exactly as the board had
 * it and no longer is. A change made since sending was never Claude's, so undoing only that leaves the send alone.
 */
export function undoneSends(from: TrackedEdit[], to: TrackedEdit[], sent: Record<string, Edit>): string[] {
  return from.flatMap((was) => {
    const id = was.edit.id;
    const waiting = sent[id];
    if (waiting?.status !== 'pending') return [];
    const now = to.find((t) => t.edit.id === id);
    const gone = !now || (sameChanges(was, waiting) && !sameChanges(now, waiting));
    return gone ? [id] : [];
  });
}

/** What became of each, by the edits the server holds afterwards. */
export function takenBackNotes(
  asked: string[],
  held: Record<string, Edit>,
  name: (id: string) => string,
  was: (id: string) => TrackedEdit | undefined = () => undefined,
): TakenBackNote[] {
  return asked.map((id) => ({ id, name: name(id), outcome: id in held ? 'kept' : 'withdrawn', was: was(id) }));
}

/** The edits whose taker has applied them after all: the code now has a change the board undid. */
export function landedSends(notes: TakenBackNote[], sent: Record<string, Edit>): TrackedEdit[] {
  return notes.flatMap(({ id, outcome, was }) => {
    const status = sent[id]?.status;
    return outcome === 'kept' && was && (status === 'applied' || status === 'verified') ? [was] : [];
  });
}

/** The board's edits with the changes that take those out of the code again, unsent (undoRebase.ts). */
export function putBackLanded(edits: TrackedEdit[], landed: TrackedEdit[], ledger?: SourceLedger): TrackedEdit[] {
  const ids = new Set(landed.map((t) => t.edit.id));
  const from = [...edits.filter((t) => !ids.has(t.edit.id)), ...landed];
  return rebaseUndone(edits, from, (t) => ids.has(t.edit.id), ledger);
}

/**
 * The notes still true of the board: one sent again is no longer taken back, and one Claude kept stops being "undone"
 * when redo puts back what Claude has.
 */
export function standingNotes(
  notes: TakenBackNote[],
  edits: TrackedEdit[],
  sent: Record<string, Edit>,
): TakenBackNote[] {
  return notes.filter(({ id, outcome }) => {
    const held = sent[id];
    if (outcome === 'withdrawn') return !held;
    const onBoard = edits.find((t) => t.edit.id === id);
    return !!held && held.status !== 'failed' && !(onBoard && sameChanges(onBoard, held));
  });
}

/** The words for a note: on the edit's own row, or, with `named`, where the edit has no row. */
export function takenBackText(note: TakenBackNote, agent: string, named: boolean): string {
  if (note.outcome === 'kept') {
    const what = named ? `“${note.name}” was undone here` : 'Undone here';
    return `${what}, but ${agent} already has it and may still apply it.`;
  }
  return named
    ? `“${note.name}” was undone, so it’s no longer waiting for ${agent}.`
    : `Taken back from ${agent} by undo. Send it if you still want this.`;
}
