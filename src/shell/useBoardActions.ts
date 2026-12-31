import type { CanvasItem } from '../model/board.ts';
import { type AddingActions, type AddingOptions, boardAdding } from './boardAdding.ts';
import { shellPointer } from './boardWheel.ts';
import { deleteItem } from './deleteItem.ts';
import { type ScreenActions, type ScreenOptions, screenActions } from './screenActions.ts';
import type { BoardApi } from './useBoard.ts';
import type { EditSendingApi } from './useEditSending.ts';
import type { SelectionApi } from './useSelection.ts';

interface Options
  extends Omit<AddingOptions, 'boards' | 'camera' | 'selection' | 'sending'>,
    Omit<ScreenOptions, 'boards' | 'camera' | 'selection'> {
  boards: AddingOptions['boards'] & ScreenOptions['boards'] & Pick<BoardApi, 'removeItem' | 'detachSizes'>;
  camera: AddingOptions['camera'] & ScreenOptions['camera'];
  selection: AddingOptions['selection'] &
    ScreenOptions['selection'] &
    Pick<SelectionApi, 'activeId' | 'canvasSel' | 'selection' | 'setActiveId' | 'setSelection'>;
  sending: Pick<EditSendingApi, 'discardVariant' | 'inSource'>;
}

export interface BoardActionsApi extends AddingActions, ScreenActions {
  deleteSelected: () => void;
  /** Remove this thing, selected or not (deleteItem.ts). */
  deleteItem: (item: CanvasItem) => void;
  /** Copy the selected screen or note to the board's clipboard (⌘C). */
  copySelected: () => void;
  /** Paste what was copied (⌘V): at the pointer when it's over the board, else beside the original. */
  pasteAtPointer: () => void;
  /** Duplicate the selected screen or note (⌘D). */
  duplicateSelected: () => void;
  /** Take a screen out of the set of sizes it's shown at. */
  detachSizes: (frameId: string) => void;
}

/** Adding to and changing the board, with what has to follow. Nothing here holds state of its own. */
export function useBoardActions(opts: Options): BoardActionsApi {
  const { boards, selection, sending } = opts;
  const { canvasSel } = selection;

  const remove = (item: CanvasItem) => deleteItem(item, { boards, selection, sending });

  const adding = boardAdding(opts);
  return {
    ...adding,
    ...screenActions(opts),
    deleteSelected: () => {
      if (canvasSel) remove(canvasSel);
    },
    deleteItem: remove,
    copySelected: () => {
      if (canvasSel) adding.copy(canvasSel);
    },
    pasteAtPointer: () => adding.paste(shellPointer.at() ?? undefined),
    duplicateSelected: () => {
      if (canvasSel) adding.duplicate(canvasSel);
    },
    detachSizes: boards.detachSizes,
  };
}
