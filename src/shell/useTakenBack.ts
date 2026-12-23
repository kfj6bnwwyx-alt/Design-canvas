import { useState } from 'react';
import { editName } from './EditRow.tsx';
import type { TrackedEdit } from './edits.ts';
import { standingNotes, type TakenBackNote, takenBackNotes, undoneSends } from './takenBack.ts';
import type { SentEditsApi } from './useSentEdits.ts';

export interface TakenBackApi {
  notes: TakenBackNote[];
  /** Undo went from one list of edits to another: take back what was waiting and no longer stands. */
  undone: (from: TrackedEdit[], to: TrackedEdit[]) => Promise<void>;
}

export function useTakenBack(edits: TrackedEdit[], sentEdits: Pick<SentEditsApi, 'sent' | 'takeBack'>): TakenBackApi {
  const [notes, setNotes] = useState<TakenBackNote[]>([]);
  const undone = async (from: TrackedEdit[], to: TrackedEdit[]) => {
    const asked = undoneSends(from, to, sentEdits.sent);
    if (!asked.length) return;
    const held = await sentEdits.takeBack(asked);
    if (!held) return;
    const name = (id: string) => {
      const was = from.find((t) => t.edit.id === id);
      return was ? editName(was.edit) : id;
    };
    const next = takenBackNotes(asked, held, name);
    setNotes((old) => [...old.filter((n) => !asked.includes(n.id)), ...next]);
  };
  return { notes: standingNotes(notes, edits, sentEdits.sent), undone };
}
