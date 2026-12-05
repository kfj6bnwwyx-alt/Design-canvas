// Keys in a table cell. A GFM cell is one line, so Enter can't start a paragraph in it: it moves to the cell below,
// adding a row after the last one, as in a spreadsheet. Shift+Enter, a line break elsewhere, does nothing in a cell,
// since a cell can't hold one either.

import { type EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { addRowAfter, isInTable, selectedRect, TableMap } from '@tiptap/pm/tables';

type Dispatch = ((tr: Transaction) => void) | undefined;

/** The caret at the start of the cell at `row`, `col` of the table starting at `tableStart`, in `tr`'s document. */
function intoCell(tr: Transaction, tableStart: number, row: number, col: number): Transaction {
  const table = tr.doc.nodeAt(tableStart - 1);
  if (!table) return tr;
  const map = TableMap.get(table);
  const cell = tableStart + (map.map[row * map.width + col] ?? 0);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(cell + 1))).scrollIntoView();
}

/** Enter in a cell: the cell below, in a new row after the last. False outside a table. */
export function enterInCell(state: EditorState, dispatch: Dispatch): boolean {
  if (!isInTable(state)) return false;
  const rect = selectedRect(state);
  if (!dispatch) return true;
  if (rect.bottom < rect.map.height) {
    dispatch(intoCell(state.tr, rect.tableStart, rect.bottom, rect.left));
    return true;
  }
  let added: Transaction | null = null;
  addRowAfter(state, (tr) => {
    added = tr;
  });
  if (added) dispatch(intoCell(added, rect.tableStart, rect.bottom, rect.left));
  return true;
}

/** Shift+Enter in a cell: nothing, rather than a line break a cell can't hold. False outside a table. */
export const shiftEnterInCell = (state: EditorState): boolean => isInTable(state);
