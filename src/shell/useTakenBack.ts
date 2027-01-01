import { useEffect, useState } from 'react';
import type { TrackedEdit } from '../model/edits.ts';
import type { SourceLedger } from '../model/sourceLedger.ts';
import {
  landedSends,
  putBackLanded,
  standingNotes,
  type TakenBackNote,
  takenBackNotes,
  undoneSends,
} from '../model/takenBack.ts';
import { editName } from './EditRow.tsx';
import type { EditsApi } from './useEdits.ts';
import type { SentEditsApi } from './useSentEdits.ts';

export interface TakenBackApi {
  notes: TakenBackNote[];
  /** Undo went from one list of edits to another: take back what was waiting and no longer stands. */
  undone: (from: TrackedEdit[], to: TrackedEdit[]) => Promise<void>;
  /** Taken back too late, and applied since: each is to be put back. */
  landed: TrackedEdit[];
  /** The board has the change that puts these back, so there is nothing more to say of the undo. */
  settled: (ids: string[]) => void;
}

export function useTakenBack(edits: TrackedEdit[], sentEdits: Pick<SentEditsApi, 'sent' | 'takeBack'>): TakenBackApi {
  const [notes, setNotes] = useState<TakenBackNote[]>([]);
  const undone = async (from: TrackedEdit[], to: TrackedEdit[]) => {
    const asked = undoneSends(from, to, sentEdits.sent);
    if (!asked.length) return;
    // Where the canvas couldn't take them back Claude has them all still, as it was.
    const held = (await sentEdits.takeBack(asked)) ?? sentEdits.sent;
    const was = (id: string) => from.find((t) => t.edit.id === id);
    const name = (id: string) => {
      const t = was(id);
      return t ? editName(t.edit) : id;
    };
    const next = takenBackNotes(asked, held, name, was);
    setNotes((old) => [...old.filter((n) => !asked.includes(n.id)), ...next]);
  };
  const standing = standingNotes(notes, edits, sentEdits.sent);
  const settled = (ids: string[]) => setNotes((old) => old.filter((n) => !ids.includes(n.id)));
  return { notes: standing, undone, landed: landedSends(standing, sentEdits.sent), settled };
}

/** An undone edit that was applied anyway comes back, in the step the board is at, as a change to send. */
export function useLandedSends(
  { landed, settled }: TakenBackApi,
  edits: Pick<EditsApi, 'edits' | 'restore'>,
  ledger: SourceLedger | undefined,
  keep: (restored: TrackedEdit[]) => void,
): void {
  const ids = landed.map((t) => t.edit.id);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each set that lands
  useEffect(() => {
    if (!ids.length) return;
    const restored = putBackLanded(edits.edits, landed, ledger);
    if (restored !== edits.edits) {
      keep(restored);
      edits.restore(restored);
    }
    settled(ids);
  }, [ids.join(',')]);
}
