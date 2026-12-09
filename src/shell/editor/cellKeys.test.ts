import type { Node as PmNode } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { enterInCell, shiftEnterInCell } from './cellKeys.ts';
import { editorSchema } from './schema.ts';
import { readDoc } from './sourceDoc.ts';

const schema = editorSchema();
const TABLE = '| a | b |\n| --- | --- |\n| c | d |\n';

/** A state with the caret in the cell whose text is `text`. */
function caretIn(body: string, text: string): EditorState {
  const doc = readDoc(body, schema)?.doc as PmNode;
  let at = -1;
  doc.descendants((node, pos) => {
    if (node.isText && node.text === text) at = pos + node.nodeSize;
    return at < 0;
  });
  return EditorState.create({ doc, selection: TextSelection.create(doc, at) });
}

/** The state after the command, and the text of the cell the caret is in. */
function pressed(state: EditorState, command: typeof enterInCell) {
  let next = state;
  const done = command(state, (tr: Transaction) => {
    next = state.apply(tr);
  });
  const { $from } = next.selection;
  return { done, next, cell: $from.node($from.depth - 1).textContent, row: $from.index($from.depth - 3) };
}

describe('Enter in a table cell', () => {
  it('moves to the cell below', () => {
    const { done, cell, row, next } = pressed(caretIn(TABLE, 'b'), enterInCell);
    expect(done).toBe(true);
    expect([row, cell]).toEqual([1, 'd']);
    expect(next.doc.eq(caretIn(TABLE, 'b').doc)).toBe(true);
  });

  it('adds a row after the last and moves into it', () => {
    const { cell, row, next } = pressed(caretIn(TABLE, 'c'), enterInCell);
    expect([row, cell]).toEqual([2, '']);
    expect(next.doc.firstChild?.childCount).toBe(3);
  });

  it('does nothing outside a table', () => {
    expect(enterInCell(caretIn('Para.\n', 'Para.'), undefined)).toBe(false);
  });
});

describe('Shift+Enter in a table cell', () => {
  it('is taken, and changes nothing', () => {
    expect(shiftEnterInCell(caretIn(TABLE, 'a'))).toBe(true);
    expect(shiftEnterInCell(caretIn('Para.\n', 'Para.'))).toBe(false);
  });
});
