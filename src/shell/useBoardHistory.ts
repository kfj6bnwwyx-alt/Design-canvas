import { useMemo } from 'react';
import { type Layers, visibleBoard } from './layers.ts';
import { stillDrawn } from './selection.ts';
import type { useBoard } from './useBoard.ts';
import type { useBoardActions } from './useBoardActions.ts';
import { useDraftText } from './useDraftText.ts';
import type { useEdits } from './useEdits.ts';
import type { useSelection } from './useSelection.ts';
import { useUndo } from './useUndo.ts';

interface Options {
  boards: Pick<ReturnType<typeof useBoard>, 'board' | 'restore' | 'sizes'>;
  edits: Pick<ReturnType<typeof useEdits>, 'edits' | 'restore'>;
  actions: Pick<ReturnType<typeof useBoardActions>, 'navigate' | 'reloadPage'>;
  selection: Pick<ReturnType<typeof useSelection>, 'selection' | 'setSelection'>;
  layers: Layers;
}

/** Text changed in place on a draft, and undo over that, the board and the edits. */
export function useBoardHistory({ boards, edits, actions, selection, layers }: Options) {
  const { board, sizes } = boards;
  const draftText = useDraftText(actions.reloadPage);
  const snapshot = useMemo(
    () => board && { board, edits: edits.edits, drafts: draftText.drafts },
    [board, edits.edits, draftText.drafts],
  );
  const history = useUndo(snapshot, (to, from) => {
    boards.restore(to.board);
    edits.restore(to.edits);
    draftText.restore(to.drafts, from.drafts).catch(() => {});
    // A screen's page changing takes a load, unlike the rest of the board.
    for (const f of to.board.frames) {
      const was = from.board.frames.find((old) => old.id === f.id);
      if (was && was.path !== f.path) actions.navigate(f.id, f.path);
    }
    if (!stillDrawn(selection.selection, visibleBoard(to.board, layers), sizes)) selection.setSelection(null);
  });
  return { draftText, history };
}
