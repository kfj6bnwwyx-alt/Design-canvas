// A grip on the caret's row and one on its column, which drag it to a new place (`moveRowTo`, `moveColumnTo`). The
// toolbar's buttons stay for the keyboard. A drag is one step of undo, however far, and Esc puts it back unmoved.

import type { Editor } from '@tiptap/core';
import { isInTable } from '@tiptap/pm/tables';
import { type PointerEvent, useEffect, useReducer, useRef, useState } from 'react';
import { caretCell, moveColumnTo, moveRowTo } from './tableControls.ts';
import { dropEdge, type Span, slotAt } from './tableDrag.ts';

type Kind = 'row' | 'col';

/** Where the table and its rows and columns are on screen, and which row and column the caret is in. */
interface Measure {
  box: DOMRect;
  rows: Span[];
  cols: Span[];
  row: number;
  col: number;
}

function measure(editor: Editor): Measure | null {
  const { state, view } = editor;
  const at = isInTable(state) ? caretCell(state) : null;
  if (!at) return null;
  const table = (view.domAtPos(state.selection.from).node as Node).parentElement?.closest('table');
  if (!table?.rows.length) return null;
  const rows = [...table.rows].map((r) => r.getBoundingClientRect());
  const cells = [...table.rows[0].cells].map((c) => c.getBoundingClientRect());
  return {
    box: table.getBoundingClientRect(),
    rows: rows.map((r) => ({ start: r.top, end: r.bottom })),
    cols: cells.map((c) => ({ start: c.left, end: c.right })),
    row: at.row,
    col: at.col,
  };
}

interface Drag {
  kind: Kind;
  from: number;
  to: number;
}

/** How thick a grip is drawn, to fit between the toolbar and the table; it takes a press a little outside itself. */
const GRIP = 7;

function useRedraw(editor: Editor) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    editor.on('transaction', redraw);
    // Any scroll or resize moves the table on screen, whatever scrolls.
    window.addEventListener('scroll', redraw, true);
    window.addEventListener('resize', redraw);
    return () => {
      editor.off('transaction', redraw);
      window.removeEventListener('scroll', redraw, true);
      window.removeEventListener('resize', redraw);
    };
  }, [editor]);
}

/** Esc, while a drag is on: the drag is let go unmoved, and the key goes no further (it would close the document). */
function useEscapeCancels(active: boolean, cancel: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      cancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active, cancel]);
}

/** The slot a drag of `kind` is over for a pointer at `e`, from a fresh look at the table. */
function slotFor(editor: Editor, kind: Kind, e: PointerEvent): number | null {
  const m = measure(editor);
  if (!m) return null;
  return kind === 'row' ? slotAt(m.rows, e.clientY, 1) : slotAt(m.cols, e.clientX);
}

export default function TableGrips({ editor, root }: { editor: Editor; root: HTMLElement | null }) {
  useRedraw(editor);
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const set = (next: Drag | null) => {
    live.current = next;
    setDrag(next);
  };
  const cancel = () => set(null);
  useEscapeCancels(drag !== null, cancel);
  const m = measure(editor);
  const origin = root?.getBoundingClientRect();
  if (!m || !origin) return null;

  const begin = (kind: Kind) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    // The caret stays in its cell, so the move acts on that row and column.
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = kind === 'row' ? m.row : m.col;
    set({ kind, from, to: from });
  };
  const move = (e: PointerEvent) => {
    const now = live.current;
    if (!now) return;
    const to = slotFor(editor, now.kind, e);
    if (to !== null && to !== now.to) set({ ...now, to });
  };
  const finish = (e: PointerEvent) => {
    const now = live.current;
    if (!now) return;
    set(null);
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (now.to === now.from) return;
    const go = now.kind === 'row' ? moveRowTo(now.to) : moveColumnTo(now.to);
    go(editor.state, editor.view.dispatch);
    editor.view.focus();
  };
  const handlers = (kind: Kind) => ({
    onPointerDown: begin(kind),
    onPointerMove: move,
    onPointerUp: finish,
    onPointerCancel: cancel,
  });

  const rowSpan = m.rows[m.row];
  const colSpan = m.cols[m.col];
  const line = drag && (drag.kind === 'row' ? m.rows : m.cols);
  const edge = drag && line ? dropEdge(line, drag.from, drag.to) : 0;
  return (
    <div className="table-grips" aria-hidden="true">
      {m.row > 0 && rowSpan && (
        <div
          className="table-grip table-grip-row"
          data-dragging={drag?.kind === 'row'}
          title="Drag this row to another place (the head row stays first)"
          style={{
            left: m.box.left - origin.left - GRIP - 2,
            top: rowSpan.start - origin.top,
            height: rowSpan.end - rowSpan.start,
          }}
          {...handlers('row')}
        />
      )}
      {colSpan && (
        <div
          className="table-grip table-grip-col"
          data-dragging={drag?.kind === 'col'}
          title="Drag this column to another place"
          style={{
            left: colSpan.start - origin.left,
            top: m.box.top - origin.top - GRIP - 2,
            width: colSpan.end - colSpan.start,
          }}
          {...handlers('col')}
        />
      )}
      {drag && drag.to !== drag.from && (
        <div
          className={`table-drop table-drop-${drag.kind}`}
          style={
            drag.kind === 'row'
              ? { left: m.box.left - origin.left, top: edge - origin.top, width: m.box.width }
              : { left: edge - origin.left, top: m.box.top - origin.top, height: m.box.height }
          }
        />
      )}
    </div>
  );
}
