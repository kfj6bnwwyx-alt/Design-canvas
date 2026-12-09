// Taking one thing off the board, with what has to follow: a variant's edits go with it, and the selection and the
// active screen go if they were it. The thing is named, not taken from the selection, so the right-click menu a
// screen's page opened can act on its screen without having selected it first.

import type { Board, CanvasItem } from './board.ts';
import type { BoardApi } from './useBoard.ts';
import type { EditSendingApi } from './useEditSending.ts';
import type { SelectionApi } from './useSelection.ts';

export interface DeleteParts {
  boards: { board: Board | null } & Pick<BoardApi, 'removeItem'>;
  selection: Pick<SelectionApi, 'activeId' | 'canvasSel' | 'selection' | 'setActiveId' | 'setSelection'>;
  sending: Pick<EditSendingApi, 'discardVariant'>;
}

const sameItem = (a: CanvasItem | null, b: CanvasItem) => !!a && a.kind === b.kind && a.id === b.id;

/** Remove `item`; nothing follows when it stays (the last screen does). */
export function deleteItem(item: CanvasItem, { boards, selection, sending }: DeleteParts): void {
  const frame = item.kind === 'frame' ? boards.board?.frames.find((f) => f.id === item.id) : undefined;
  if (!boards.removeItem(item)) return;
  if (frame?.variant) sending.discardVariant(frame);
  // Edits made in a deleted screen stay in the list; their elements just aren't on screen.
  if (item.kind === 'frame' && item.id === selection.activeId) selection.setActiveId('');
  const sel = selection.selection;
  const inIt = item.kind === 'frame' && sel?.kind === 'element' && sel.frameId === item.id;
  if (inIt || sameItem(selection.canvasSel, item)) selection.setSelection(null);
}
