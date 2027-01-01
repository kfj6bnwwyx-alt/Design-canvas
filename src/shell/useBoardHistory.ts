import { useEffect, useMemo } from 'react';
import { fixSnapshot } from '../model/boardChanges.ts';
import { withChangeCarried } from '../model/carriedChange.ts';
import { withEditsCarried } from '../model/carriedEdits.ts';
import { draftSwaps } from '../model/draftSwaps.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { startedAt } from '../model/outsideBoard.ts';
import { pageMoved as pageMovedIn } from '../model/pageMoves.ts';
import { movedSnapshot } from '../model/placed.ts';
import type { SourceLedger } from '../model/sourceLedger.ts';
import { rebaseUndone } from '../model/undoRebase.ts';
import { type Layers, visibleBoard } from './layers.ts';
import { stillDrawn } from './selection.ts';
import type { BoardApi } from './useBoard.ts';
import type { BoardActionsApi } from './useBoardActions.ts';
import { type DraftTextApi, useDraftText } from './useDraftText.ts';
import type { EditsApi } from './useEdits.ts';
import type { SelectionApi } from './useSelection.ts';
import { type TakenBackApi, useLandedSends } from './useTakenBack.ts';
import { type UndoApi, useUndo } from './useUndo.ts';

interface Options {
  boards: Pick<BoardApi, 'board' | 'restore' | 'sizes'> &
    Partial<Pick<BoardApi, 'serverFixed' | 'placementMoved' | 'outsideAdopted'>>;
  edits: Pick<EditsApi, 'edits' | 'restore'> & Partial<Pick<EditsApi, 'carried'>>;
  actions: Pick<BoardActionsApi, 'navigate' | 'reloadPage'>;
  selection: Pick<SelectionApi, 'selection' | 'setSelection'>;
  layers: Layers;
  /** Whether an edit is in the source (applied or verified): what undo leaves is then told from there (undoRebase.ts). */
  inSource: (t: TrackedEdit) => boolean;
  /** What the source was seen to hold as edits verified. */
  ledger?: SourceLedger;
  /** Undo went from one list of edits to another: one sent and still waiting is taken back. */
  undone?: (from: TrackedEdit[], to: TrackedEdit[]) => void;
  /** Sends undo couldn't take back, to be put back once applied. */
  takenBack?: TakenBackApi;
  /** Says what went wrong, where other failures on the board are said. */
  report: (err: Error) => void;
  /** Text someone typed in a draft that the file, changed since, had no place for: to be given back. */
  typedLost?: (typed: string) => void;
}

const NOTHING_TAKEN: TakenBackApi = { notes: [], undone: async () => {}, landed: [], settled: () => {} };

interface BoardHistoryApi {
  draftText: DraftTextApi;
  history: UndoApi;
  /** A page took its screen to another address: every step has it there, and it isn't a step. */
  pageMoved: (frameId: string, from: string, to: string) => void;
}

/** Text changed in place on a draft, and undo over that, the board and the edits. */
export function useBoardHistory({
  boards,
  edits,
  actions,
  selection,
  layers,
  inSource,
  ledger,
  undone,
  takenBack = NOTHING_TAKEN,
  report,
  typedLost,
}: Options): BoardHistoryApi {
  const { board, sizes } = boards;
  const draftText = useDraftText(actions.reloadPage, typedLost);
  const snapshot = useMemo(
    () => board && { board, edits: edits.edits, drafts: draftText.drafts },
    [board, edits.edits, draftText.drafts],
  );
  const history = useUndo(snapshot, (to, from, undoing) => {
    boards.restore(to.board);
    // The source stays as Claude left it: what undo takes off it comes back as a change to send.
    const restored = rebaseUndone(to.edits, from.edits, inSource, ledger, inSource);
    if (restored !== to.edits) history.reshape((h) => ({ ...h, present: { ...h.present, edits: restored } }));
    edits.restore(restored);
    if (undoing) undone?.(from.edits, restored);
    draftText.restore(to.drafts, from.drafts).catch(report);
    // A screen's page changing takes a load, unlike the rest of the board.
    for (const f of to.board.frames) {
      const was = from.board.frames.find((old) => old.id === f.id);
      if (was && was.path !== f.path) actions.navigate(f.id, f.path);
    }
    if (!stillDrawn(selection.selection, visibleBoard(to.board, layers), sizes)) selection.setSelection(null);
  });
  useLandedSends(takenBack, edits, ledger, (restored) =>
    history.reshape((h) => ({ ...h, present: { ...h.present, edits: restored } })),
  );
  // What the server kept from a save (a hide another tab made, a document's name) goes into every step too.
  const fixed = boards.serverFixed;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each change the server makes
  useEffect(() => {
    if (fixed) history.rewrite(fixSnapshot(fixed.fix));
  }, [fixed]);
  // Another tab's save is put into every step, so undo here goes on working; a board taken from a pull or an edit by
  // hand starts the history over: no step may put the old one back.
  const adopted = boards.outsideAdopted;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each board taken
  useEffect(() => {
    if (!adopted) return;
    history.reshape(
      adopted.carriedFrom ? withChangeCarried(adopted.carriedFrom, adopted.board) : startedAt(adopted.board),
    );
    if (!adopted.carriedFrom) return;
    for (const f of draftSwaps(adopted.carriedFrom, adopted.board)) actions.navigate(f.id, f.path);
  }, [adopted]);
  // Another browser's changes to the edits, the same way: in every step, and no step of their own.
  const carried = edits.carried;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each list taken
  useEffect(() => {
    if (carried) history.reshape(withEditsCarried(carried));
  }, [carried]);
  // Screens laid out again for their pages' heights are where they are in every step, not a step of their own.
  const placed = boards.placementMoved;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each time they are moved
  useEffect(() => {
    if (placed) history.rewrite(movedSnapshot(placed.moves));
  }, [placed]);
  const pageMoved = (frameId: string, from: string, to: string) =>
    history.reshape((h) => pageMovedIn(h, frameId, from, to));
  return { draftText, history, pageMoved };
}
