// The table controls of the formatted editor: add a column, delete one, and align one. They are ProseMirror commands on
// the column the caret is in, so the toolbar's buttons and the tests share them. A column's alignment is Markdown's
// delimiter row (`:--`, `:-:`, `--:`), which is read from the head's cell; every cell of the column holds it, so the
// table is drawn as it will read. A row or a column moves a place at a time, or by a drag to any place; the head row is the head, so it stays
// first and no row moves above it.

import type { Node as PmNode } from '@tiptap/pm/model';
import { type EditorState, Selection, type Transaction } from '@tiptap/pm/state';
import {
  addColumnAfter,
  deleteColumn,
  deleteRow,
  isInTable,
  moveTableColumn,
  moveTableRow,
  selectedRect,
  TableMap,
} from '@tiptap/pm/tables';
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

/** The one body cell or column the caret is in, as its row and column; null outside a table or with several selected. */
function single(state: EditorState): { row: number; col: number; width: number; height: number } | null {
  if (!isInTable(state)) return null;
  const { top, bottom, left, right, map } = selectedRect(state);
  if (bottom - top !== 1 || right - left !== 1) return null;
  return { row: top, col: left, width: map.width, height: map.height };
}

/** Whether the caret's row can move to body row `to`: never the head row, nor above it, and not where it is. */
export function canMoveRowTo(state: EditorState, to: number): boolean {
  const at = single(state);
  return !!at && at.row > 0 && to >= 1 && to < at.height && to !== at.row;
}

/** Whether the caret's column can move to column `to` and stay in the table, and not where it is. */
export function canMoveColumnTo(state: EditorState, to: number): boolean {
  const at = single(state);
  return !!at && to >= 0 && to < at.width && to !== at.col;
}

/** Whether the caret's row can move `by` (-1 up, 1 down) among the body rows: never the head row, nor above it. */
export const canMoveRow = (state: EditorState, by: -1 | 1): boolean => {
  const at = single(state);
  return !!at && canMoveRowTo(state, at.row + by);
};

/** Whether the caret's column can move `by` (-1 left, 1 right) and stay in the table. */
export const canMoveColumn = (state: EditorState, by: -1 | 1): boolean => {
  const at = single(state);
  return !!at && canMoveColumnTo(state, at.col + by);
};

/** Where the cell at `row`, `col` of the table `tableStart` starts at, in the table node `table`. */
function cellIn(table: PmNode, tableStart: number, row: number, col: number): number {
  const map = TableMap.get(table);
  return tableStart + (map.map[row * map.width + col] ?? 0);
}

/**
 * After a move, the caret back in the cell it was in, at the same place in its text, now at `row`, `col`. The table is
 * found where it was in the document the move made: the move replaces the table, so the selection the move mapped
 * can be outside it (in the paragraph that follows).
 */
function caretBack(tr: Transaction, before: EditorState, row: number, col: number): Transaction {
  const was = selectedRect(before);
  const offset = before.selection.head - cellIn(was.table, was.tableStart, was.top, was.left) - 1;
  const table = tr.doc.nodeAt(was.tableStart - 1);
  if (!table) return tr;
  const at = cellIn(table, was.tableStart, row, col);
  const size = tr.doc.nodeAt(at)?.content.size ?? 0;
  return tr.setSelection(Selection.near(tr.doc.resolve(at + 1 + Math.min(Math.max(offset, 0), size))));
}

/** A command moving the caret's row to body row `to`, in one step, the caret staying in its cell. */
export const moveRowTo =
  (to: number) =>
  (state: EditorState, dispatch?: Dispatch): boolean => {
    const at = single(state);
    if (!at || !canMoveRowTo(state, to)) return false;
    if (!dispatch) return true;
    return moveTableRow({ from: at.row, to, select: false })(state, (tr) => dispatch(caretBack(tr, state, to, at.col)));
  };

/** A command moving the caret's column to `to`, its head and alignment with it, in one step, the caret staying in its cell. */
export const moveColumnTo =
  (to: number) =>
  (state: EditorState, dispatch?: Dispatch): boolean => {
    const at = single(state);
    if (!at || !canMoveColumnTo(state, to)) return false;
    if (!dispatch) return true;
    return moveTableColumn({ from: at.col, to, select: false })(state, (tr) =>
      dispatch(caretBack(tr, state, at.row, to)),
    );
  };

/** A command moving the caret's row `by` places among the body rows, the caret staying in its cell. */
export const moveRow =
  (by: -1 | 1) =>
  (state: EditorState, dispatch?: Dispatch): boolean => {
    const at = single(state);
    return !!at && moveRowTo(at.row + by)(state, dispatch);
  };

/** A command moving the caret's column `by` places, its head and alignment with it, the caret staying in its cell. */
export const moveColumn =
  (by: -1 | 1) =>
  (state: EditorState, dispatch?: Dispatch): boolean => {
    const at = single(state);
    return !!at && moveColumnTo(at.col + by)(state, dispatch);
  };

/** The caret's row and column in its table, and the table's size; null outside one or with several cells selected. */
export const caretCell = single;
