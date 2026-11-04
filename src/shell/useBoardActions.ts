import { type AddingActions, type AddingOptions, boardAdding } from './boardAdding.ts';
import { type ScreenActions, type ScreenOptions, screenActions } from './screenActions.ts';
import type { BoardApi } from './useBoard.ts';
import type { EditSendingApi } from './useEditSending.ts';
import type { SelectionApi } from './useSelection.ts';

interface Options
  extends Omit<AddingOptions, 'boards' | 'camera' | 'selection' | 'sending'>,
    Omit<ScreenOptions, 'boards' | 'camera' | 'selection'> {
  boards: AddingOptions['boards'] & ScreenOptions['boards'] & Pick<BoardApi, 'removeItem'>;
  camera: AddingOptions['camera'] & ScreenOptions['camera'];
  selection: AddingOptions['selection'] &
    ScreenOptions['selection'] &
    Pick<SelectionApi, 'activeId' | 'canvasSel' | 'setActiveId' | 'setSelection'>;
  sending: Pick<EditSendingApi, 'discardVariant' | 'inSource'>;
}

export interface BoardActionsApi extends AddingActions, ScreenActions {
  deleteSelected: () => void;
}

/** Adding to and changing the board, with what has to follow. Nothing here holds state of its own. */
export function useBoardActions(opts: Options): BoardActionsApi {
  const { boards, selection, sending } = opts;
  const { canvasSel } = selection;

  const deleteSelected = () => {
    const frame = canvasSel?.kind === 'frame' ? boards.board?.frames.find((f) => f.id === canvasSel.id) : undefined;
    if (!canvasSel || !boards.removeItem(canvasSel)) return;
    if (frame?.variant) sending.discardVariant(frame);
    // Edits made in a deleted screen stay in the list; their elements just aren't on screen.
    if (canvasSel.kind === 'frame' && canvasSel.id === selection.activeId) selection.setActiveId('');
    selection.setSelection(null);
  };

  return { ...boardAdding(opts), ...screenActions(opts), deleteSelected };
}
