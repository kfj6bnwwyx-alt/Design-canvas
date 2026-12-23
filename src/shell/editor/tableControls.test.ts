import { history, undo } from '@tiptap/pm/history';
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
  canMoveColumn,
  canMoveColumnTo,
  canMoveRow,
  canMoveRowTo,
  canRemoveColumn,
  canRemoveRow,
  columnAlign,
  moveColumn,
  moveColumnTo,
  moveRow,
  moveRowTo,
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

describe('moving a row', () => {
  const THREE = '| a | b |\n| --- | :-: |\n| c | d |\n| e | f |\n';

  it('moves a body row up or down among the body rows, written as a valid table', () => {
    const down = run(caretIn(THREE, 'c'), moveRow(1));
    expect(written(down)).toEqual({ md: '| a | b |\n| --- | :-: |\n| e | f |\n| c | d |', same: true });
    const up = run(caretIn(THREE, 'e'), moveRow(-1));
    expect(written(up)).toEqual({ md: '| a | b |\n| --- | :-: |\n| e | f |\n| c | d |', same: true });
  });

  it('keeps the head row the head: it never moves, and nothing moves above it', () => {
    expect(canMoveRow(caretIn(THREE, 'a'), 1)).toBe(false);
    expect(canMoveRow(caretIn(THREE, 'c'), -1)).toBe(false);
    expect(canMoveRow(caretIn(THREE, 'e'), 1)).toBe(false);
    expect(canMoveRow(caretIn(THREE, 'c'), 1)).toBe(true);
    expect(canMoveRow(caretIn(THREE, 'e'), -1)).toBe(true);
    expect(moveRow(-1)(caretIn(THREE, 'c'), undefined)).toBe(false);
    expect(written(run(caretIn(THREE, 'a'), moveRow(1))).md).toBe('| a | b |\n| --- | :-: |\n| c | d |\n| e | f |');
  });

  it('leaves the caret in the same cell of the moved row, at the same place', () => {
    const state = run(caretIn(THREE, 'c'), moveRow(1));
    expect(state.selection.$from.parent.textContent).toBe('c');
    expect(state.selection.$from.parentOffset).toBe(1);
    expect(canMoveRow(state, 1)).toBe(false);
    expect(canMoveRow(state, -1)).toBe(true);
  });

  it('does nothing outside a table, or with several rows selected', () => {
    expect(canMoveRow(caretIn('Para.\n', 'Para.'), 1)).toBe(false);
    expect(moveRow(1)(caretIn('Para.\n', 'Para.'), undefined)).toBe(false);
    const state = caretIn(THREE, 'c');
    const cells: number[] = [];
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'tableCell') cells.push(pos);
    });
    const across = state.apply(state.tr.setSelection(CellSelection.create(state.doc, cells[0] ?? 0, cells.at(-1))));
    expect(canMoveRow(across, 1)).toBe(false);
  });
});

describe('moving in a table with something after it', () => {
  // The move replaces the table, so a caret in it maps out of it, to the paragraph that follows.
  const AFTER = '| a | b |\n| --- | :-: |\n| c | d |\n| e | f |\n\nAfter.\n';

  it('moves a row, and keeps the caret in its cell', () => {
    const state = run(caretIn(AFTER, 'c'), moveRow(1));
    expect(written(state).md).toBe('| a | b |\n| --- | :-: |\n| e | f |\n| c | d |\n\nAfter.');
    expect(state.selection.$from.parent.textContent).toBe('c');
    expect(canMoveRow(state, 1)).toBe(false);
  });

  it('moves a column, and keeps the caret in its cell', () => {
    const state = run(caretIn(AFTER, 'e'), moveColumn(1));
    expect(written(state).md).toBe('| b | a |\n| :-: | --- |\n| d | c |\n| f | e |\n\nAfter.');
    expect(state.selection.$from.parent.textContent).toBe('e');
  });
});

describe('moving a column', () => {
  const THREE = '| a | b | c |\n| --- | :-: | --: |\n| d | e | f |\n';

  it('moves a column left or right with its head, cells and alignment', () => {
    const right = run(caretIn(THREE, 'a'), moveColumn(1));
    expect(written(right)).toEqual({ md: '| b | a | c |\n| :-: | --- | --: |\n| e | d | f |', same: true });
    const left = run(caretIn(THREE, 'f'), moveColumn(-1));
    expect(written(left)).toEqual({ md: '| a | c | b |\n| --- | --: | :-: |\n| d | f | e |', same: true });
  });

  it('stops at the ends, and does nothing outside a table', () => {
    expect(canMoveColumn(caretIn(THREE, 'a'), -1)).toBe(false);
    expect(canMoveColumn(caretIn(THREE, 'c'), 1)).toBe(false);
    expect(canMoveColumn(caretIn(THREE, 'b'), 1)).toBe(true);
    expect(canMoveColumn(caretIn('Para.\n', 'Para.'), 1)).toBe(false);
    expect(moveColumn(-1)(caretIn(THREE, 'a'), undefined)).toBe(false);
  });

  it('keeps the head row a head row of heads, and the caret in the moved cell', () => {
    const state = run(caretIn(THREE, 'a'), moveColumn(1));
    const kinds: string[] = [];
    state.doc.descendants((node) => {
      if (node.type.name === 'tableCell' || node.type.name === 'tableHeader') kinds.push(node.type.name);
    });
    expect(kinds).toEqual(['tableHeader', 'tableHeader', 'tableHeader', 'tableCell', 'tableCell', 'tableCell']);
    expect(state.selection.$from.parent.textContent).toBe('a');
  });
});

describe('undoing a move', () => {
  const body = '| a | b |\n| --- | :-: |\n| c | d |\n| e | f |\n';
  const start = () => {
    const base = caretIn(body, 'c');
    return EditorState.create({ doc: base.doc, selection: base.selection, plugins: [history()] });
  };
  const undoOnce = (state: EditorState): EditorState => {
    let next = state;
    undo(state, (tr) => {
      next = state.apply(tr);
    });
    return next;
  };

  it.each([
    ['a row', moveRow(1)],
    ['a column', moveColumn(1)],
  ])('takes %s move back in one step', (_name, command) => {
    const state = start();
    const moved = run(state, command);
    expect(written(moved).md).not.toBe(written(state).md);
    expect(written(undoOnce(moved)).md).toBe(written(state).md);
  });
});

describe('moving a row or a column to any place, as a drag does', () => {
  const FOUR = '| a | b | c |\n| --- | :-: | --: |\n| d | e | f |\n| g | h | i |\n| j | k | l |\n';

  it('puts a body row at any body place in one step, the head row first, the caret in its cell', () => {
    const state = run(caretIn(FOUR, 'd'), moveRowTo(3));
    expect(written(state).md).toBe('| a | b | c |\n| --- | :-: | --: |\n| g | h | i |\n| j | k | l |\n| d | e | f |');
    expect(written(state).same).toBe(true);
    expect(state.selection.$from.parent.textContent).toBe('d');
    expect(written(run(caretIn(FOUR, 'j'), moveRowTo(1))).md).toBe(
      '| a | b | c |\n| --- | :-: | --: |\n| j | k | l |\n| d | e | f |\n| g | h | i |',
    );
  });

  it('never puts a row above the head row, nor moves the head row, nor to where it is', () => {
    expect(canMoveRowTo(caretIn(FOUR, 'g'), 0)).toBe(false);
    expect(canMoveRowTo(caretIn(FOUR, 'g'), 4)).toBe(false);
    expect(canMoveRowTo(caretIn(FOUR, 'g'), 2)).toBe(false);
    expect(canMoveRowTo(caretIn(FOUR, 'a'), 2)).toBe(false);
    expect(moveRowTo(0)(caretIn(FOUR, 'g'), undefined)).toBe(false);
  });

  it('puts a column at any place with its head, cells and alignment, the caret in its cell', () => {
    const state = run(caretIn(FOUR, 'a'), moveColumnTo(2));
    expect(written(state)).toEqual({
      md: '| b | c | a |\n| :-: | --: | --- |\n| e | f | d |\n| h | i | g |\n| k | l | j |',
      same: true,
    });
    expect(state.selection.$from.parent.textContent).toBe('a');
    expect(canMoveColumnTo(caretIn(FOUR, 'a'), 3)).toBe(false);
    expect(canMoveColumnTo(caretIn(FOUR, 'a'), 0)).toBe(false);
    expect(canMoveColumnTo(caretIn(FOUR, 'a'), -1)).toBe(false);
  });

  it('is one step of undo, however far it goes', () => {
    const start = EditorState.create({
      doc: caretIn(FOUR, 'd').doc,
      selection: caretIn(FOUR, 'd').selection,
      plugins: [history()],
    });
    const moved = run(start, moveRowTo(3));
    expect(written(moved).md).not.toBe(written(start).md);
    let undone = moved;
    undo(moved, (tr) => {
      undone = moved.apply(tr);
    });
    expect(written(undone).md).toBe(written(start).md);
  });
});
