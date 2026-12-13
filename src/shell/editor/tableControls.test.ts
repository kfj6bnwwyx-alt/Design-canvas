import type { Node as PmNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { describe, expect, it } from 'vitest';
import type { Align } from './extensions.ts';
import { editorSchema } from './schema.ts';
import { meaning, readDoc } from './sourceDoc.ts';
import {
  addColumn,
  alignColumn,
  canRemoveColumn,
  canRemoveRow,
  columnAlign,
  removeColumn,
  removeRow,
} from './tableControls.ts';
import { blocksMarkdown } from './toMd.ts';

const schema = editorSchema();
const TABLE = '| a | b |\n| --- | :-: |\n| c | d |\n';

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

type Command = (state: EditorState, dispatch?: (tr: import('@tiptap/pm/state').Transaction) => void) => boolean;
const run = (state: EditorState, command: Command): EditorState => {
  let next = state;
  command(state, (tr) => {
    next = state.apply(tr);
  });
  return next;
};

/** The Markdown the document is written as, and whether it reads back as the same document. */
function written(state: EditorState): { md: string; same: boolean } {
  const md = blocksMarkdown(state.doc);
  const back = readDoc(md, schema)?.doc;
  return { md, same: !!back && meaning(back) === meaning(state.doc) };
}

describe('adding a column', () => {
  it('puts an empty one after the caret’s column, as a head and cells, written as a valid table', () => {
    const { md, same } = written(run(caretIn(TABLE, 'a'), addColumn));
    expect(md).toBe('| a |   | b |\n| --- | --- | :-: |\n| c |   | d |');
    expect(same).toBe(true);
  });

  it('adds one at the end from the last column, and keeps the others’ alignment', () => {
    const { md, same } = written(run(caretIn(TABLE, 'd'), addColumn));
    expect(md).toBe('| a | b |   |\n| --- | :-: | --- |\n| c | d |   |');
    expect(same).toBe(true);
  });

  it('does nothing outside a table', () => {
    expect(addColumn(caretIn('Para.\n', 'Para.'), undefined)).toBe(false);
  });
});

describe('deleting a column', () => {
  it('takes out the caret’s column, its alignment with it', () => {
    const { md, same } = written(run(caretIn(TABLE, 'b'), removeColumn));
    expect(md).toBe('| a |\n| --- |\n| c |');
    expect(same).toBe(true);
  });

  it('leaves a table its only column', () => {
    const one = '| a |\n| --- |\n| c |\n';
    expect(canRemoveColumn(caretIn(one, 'a'))).toBe(false);
    expect(canRemoveColumn(caretIn(TABLE, 'a'))).toBe(true);
    expect(written(run(caretIn(one, 'a'), removeColumn)).md).toBe('| a |\n| --- |\n| c |');
  });
});

describe('deleting a row', () => {
  const THREE = '| a | b |\n| --- | --- |\n| c | d |\n| e | f |\n';

  it('takes out the caret’s body row, written as a valid table', () => {
    const { md, same } = written(run(caretIn(THREE, 'c'), removeRow));
    expect(md).toBe('| a | b |\n| --- | --- |\n| e | f |');
    expect(same).toBe(true);
  });

  it('keeps the head row and the last body row', () => {
    expect(canRemoveRow(caretIn(TABLE, 'a'))).toBe(false);
    expect(canRemoveRow(caretIn(TABLE, 'c'))).toBe(false);
    expect(canRemoveRow(caretIn(THREE, 'e'))).toBe(true);
    expect(written(run(caretIn(TABLE, 'c'), removeRow)).md).toBe('| a | b |\n| --- | :-: |\n| c | d |');
    expect(removeRow(caretIn('Para.\n', 'Para.'))).toBe(false);
  });

  it('keeps a body row when the selection spans every one of them', () => {
    const state = caretIn(THREE, 'c');
    const cells: number[] = [];
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'tableCell') cells.push(pos);
    });
    const across = state.apply(state.tr.setSelection(CellSelection.create(state.doc, cells[0] ?? 0, cells.at(-1))));
    expect(canRemoveRow(across)).toBe(false);
    expect(written(run(across, removeRow)).md).toBe('| a | b |\n| --- | --- |\n| c | d |\n| e | f |');
  });
});

describe('aligning a column', () => {
  it.each([
    ['left', ':--'],
    ['center', ':-:'],
    ['right', '--:'],
    [null, '---'],
  ] as [Align, string][])('%s is written in the delimiter row and reads back', (align, mark) => {
    const state = run(caretIn(TABLE, 'c'), alignColumn(align));
    const { md, same } = written(state);
    expect(md.split('\n')[1]).toBe(`| ${mark} | :-: |`);
    expect(same).toBe(true);
    expect(columnAlign(state)).toBe(align);
  });

  it('sets every cell of the column and none of the others', () => {
    const state = run(caretIn(TABLE, 'd'), alignColumn('right'));
    const aligns: unknown[] = [];
    state.doc.descendants((node) => {
      if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') aligns.push(node.attrs.align);
    });
    expect(aligns).toEqual([null, 'right', null, 'right']);
  });

  it('reads the caret’s column, and does nothing outside a table', () => {
    expect(columnAlign(caretIn(TABLE, 'b'))).toBe('center');
    expect(columnAlign(caretIn(TABLE, 'a'))).toBeNull();
    const para = caretIn('Para.\n', 'Para.');
    expect(columnAlign(para)).toBeNull();
    expect(alignColumn('left')(para, undefined)).toBe(false);
  });

  it('goes with the column it is set on, through a column added or deleted', () => {
    let state = run(caretIn(TABLE, 'a'), alignColumn('right'));
    state = run(state, addColumn);
    expect(written(state).md.split('\n')[1]).toBe('| --: | --- | :-: |');
    state = run(state, removeColumn);
    expect(written(state)).toEqual({ md: '|   | b |\n| --- | :-: |\n|   | d |', same: true });
  });
});
