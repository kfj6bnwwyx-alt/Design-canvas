// Undo over an edit that was sent and is still waiting: it is taken back, so Claude isn't left applying what the board
// no longer has. What someone has already taken stays with them, and is said so. Nothing here sends.
import type { Edit } from '../shared/edit.ts';
import type { TrackedEdit } from './edits.ts';

export interface TakenBackNote {
  id: string;
  name: string;
  /** `withdrawn`: Claude no longer has it. `kept`: it was already taken (or applied), so it may land. */
  outcome: 'withdrawn' | 'kept';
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
): TakenBackNote[] {
  return asked.map((id) => ({ id, name: name(id), outcome: id in held ? 'kept' : 'withdrawn' }));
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
