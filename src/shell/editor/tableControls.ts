// The table controls of the formatted editor: add a column, delete one, and align one. They are ProseMirror commands on
// the column the caret is in, so the toolbar's buttons and the tests share them. A column's alignment is Markdown's
// delimiter row (`:--`, `:-:`, `--:`), which is read from the head's cell; every cell of the column holds it, so the
// table is drawn as it will read.

import type { EditorState, Transaction } from '@tiptap/pm/state';
import { addColumnAfter, deleteColumn, deleteRow, isInTable, selectedRect } from '@tiptap/pm/tables';
import { type Align, alignOf } from './extensions.ts';

type Dispatch = ((tr: Transaction) => void) | undefined;

/** A column after the one the caret is in, empty, with the head's cell a head cell. False outside a table. */
export const addColumn = (state: EditorState, dispatch?: Dispatch): boolean => addColumnAfter(state, dispatch);

/** The column the caret is in taken out. False outside a table, and for a table's only column, which stays. */
export const removeColumn = (state: EditorState, dispatch?: Dispatch): boolean => deleteColumn(state, dispatch);

/** Whether the caret is in a table that has more than one column, so that one can be taken out. */
export function canRemoveColumn(state: EditorState): boolean {
  return isInTable(state) && selectedRect(state).map.width > 1;
}

/** Whether what's selected is body rows of a table that would keep another, so that they can be taken out. */
export function canRemoveRow(state: EditorState): boolean {
  if (!isInTable(state)) return false;
  const { top, bottom, map } = selectedRect(state);
  return top > 0 && map.height - (bottom - top) >= 2;
}

/** The body row the caret is in taken out. False where `canRemoveRow` is: the head row and a last body row stay. */
export const removeRow = (state: EditorState, dispatch?: Dispatch): boolean =>
  canRemoveRow(state) && deleteRow(state, dispatch);

/** How the caret's column is aligned: its head's cell. Null where it isn't set, and outside a table. */
export function columnAlign(state: EditorState): Align {
  if (!isInTable(state)) return null;
  const { map, tableStart, left } = selectedRect(state);
  const head = state.doc.nodeAt(tableStart + (map.map[left] ?? 0));
  return alignOf(head?.attrs.align as string | undefined);
}

/** The caret's column aligned `align` (null for none) in every cell it has. False outside a table. */
export function alignColumn(align: Align): (state: EditorState, dispatch?: Dispatch) => boolean {
  return (state, dispatch) => {
    if (!isInTable(state)) return false;
    if (!dispatch) return true;
    const { map, tableStart, left } = selectedRect(state);
    const tr = state.tr;
    for (let row = 0; row < map.height; row++) {
      const at = tableStart + (map.map[row * map.width + left] ?? 0);
      const cell = tr.doc.nodeAt(at);
      if (cell) tr.setNodeMarkup(at, undefined, { ...cell.attrs, align });
    }
    dispatch(tr);
    return true;
  };
}
