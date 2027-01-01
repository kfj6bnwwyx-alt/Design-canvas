// Taking one thing off the board, with what has to follow: a variant's edits go with it, and the selection and the
// active screen go if they were it. The thing is named, not taken from the selection, so the right-click menu a
// screen's page opened can act on its screen without having selected it first.

import type { Board, CanvasItem } from '../model/board.ts';
import type { BoardApi } from './useBoard.ts';
import type { EditSendingApi } from './useEditSending.ts';
import type { SelectionApi } from './useSelection.ts';

interface DeleteParts {
  boards: { board: Board | null } & Pick<BoardApi, 'removeItem'>;
  selection: Pick<SelectionApi, 'activeId' | 'canvasSel' | 'selection' | 'setActiveId' | 'setSelection'>;
  sending: Pick<EditSendingApi, 'deleteVariant'>;
}

const sameItem = (a: CanvasItem | null, b: CanvasItem) => !!a && a.kind === b.kind && a.id === b.id;

/** Remove `item`; nothing follows when it stays (the last screen does, and a variant whose edits can't be taken back). */
export function deleteItem(item: CanvasItem, { boards, selection, sending }: DeleteParts): void {
  const frame = item.kind === 'frame' ? boards.board?.frames.find((f) => f.id === item.id) : undefined;
  const remove = (): boolean => {
    if (!boards.removeItem(item)) return false;
    letGo(item, selection);
    return true;
  };
  if (frame?.variant) sending.deleteVariant(frame, remove);
  else remove();
}

/** Nothing stays selected or active that is gone. Edits made in a deleted screen stay in the list, if not a variant's. */
function letGo(item: CanvasItem, selection: DeleteParts['selection']): void {
  if (item.kind === 'frame' && item.id === selection.activeId) selection.setActiveId('');
  const sel = selection.selection;
  const inIt = item.kind === 'frame' && sel?.kind === 'element' && sel.frameId === item.id;
  if (inIt || sameItem(selection.canvasSel, item)) selection.setSelection(null);
}
