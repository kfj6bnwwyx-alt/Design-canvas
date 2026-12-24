// The document's text, edited formatted: what's typed reads as it will when the document is read, and is saved as
// Markdown. Loaded only when a document is opened for writing (`DocReader.tsx`), so the board doesn't carry it.

import type { Editor } from '@tiptap/core';
import { isInTable } from '@tiptap/pm/tables';
import { type ReactNode, type RefObject, useEffect, useImperativeHandle, useReducer, useRef, useState } from 'react';
import type { Align } from './extensions.ts';
import { FORMATS, linkAt, setLink } from './formatting.ts';
import { droppedNotice } from './notices.ts';
import TableGrips from './TableGrips.tsx';
import {
  addColumn,
  alignColumn,
  canMoveColumn,
  canMoveRow,
  canRemoveColumn,
  canRemoveRow,
  columnAlign,
  moveColumn,
  moveRow,
  removeColumn,
  removeRow,
} from './tableControls.ts';
import { rovingToolbar } from './toolbarKeys.ts';
import { useRichEditor } from './useRichEditor.ts';

export interface RichHandle {
  focus: (at: 'start' | 'end') => void;
}

export interface RichEditorProps {
  body: string;
  onBody: (body: string) => void;
  onBlur: () => void;
  onUnreadable: () => void;
  /** Whether the last change couldn't be written at all, so isn't saved. */
  onStuck: (stuck: boolean) => void;
  /** A change waits to be checked: how to have it checked now; null once it has been. */
  onWaiting: (flush: (() => void) | null) => void;
  /** Where the cursor goes once the editor is ready; null leaves focus where it is. */
  focusAt: 'start' | 'end' | null;
  handle: RefObject<RichHandle | null>;
  /** The Source button, at the toolbar's end. */
  children?: ReactNode;
}

/** Re-renders on each of the editor's transactions, so the buttons show what's on where the cursor is. */
function useEditorTick(editor: Editor | null) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return;
    editor.on('transaction', tick);
    return () => {
      editor.off('transaction', tick);
    };
  }, [editor]);
}

function FormatButtons({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  useEditorTick(editor);
  return (
    <>
      {FORMATS.map((f) => (
        <button
          key={f.name}
          type="button"
          aria-label={f.name}
          title={f.keys ? `${f.name}  ${f.keys}` : f.name}
          aria-pressed={f.isOn(editor)}
          disabled={f.can && !f.can(editor)}
          // Keep the selection in the text while the button is pressed.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => f.run(editor)}
        >
          {f.label}
        </button>
      ))}
      <button
        type="button"
        aria-label="Link"
        title="Link  ⌘K"
        aria-pressed={editor.isActive('link')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onLink}
      >
        Link
      </button>
    </>
  );
}

const ALIGNS: { align: Align; label: string; name: string }[] = [
  { align: 'left', label: 'Left', name: 'Align column left' },
  { align: 'center', label: 'Center', name: 'Align column center' },
  { align: 'right', label: 'Right', name: 'Align column right' },
];

type TableState = Editor['state'];
const MOVES = [
  { name: 'Move row up', title: 'Move this row up (the head row stays first)', label: '↑ Row', by: -1, row: true },
  { name: 'Move row down', title: 'Move this row down', label: '↓ Row', by: 1, row: true },
  { name: 'Move column left', title: 'Move this column left', label: '← Col', by: -1, row: false },
  { name: 'Move column right', title: 'Move this column right', label: '→ Col', by: 1, row: false },
].map(({ by, row, ...m }) => ({
  ...m,
  can: (state: TableState) => (row ? canMoveRow(state, by as -1 | 1) : canMoveColumn(state, by as -1 | 1)),
  run: row ? moveRow(by as -1 | 1) : moveColumn(by as -1 | 1),
}));

/** What the table's row and column the caret is in can do: another after it, taken out, moved, aligned. Only while in a table. */
function TableButtons({ editor }: { editor: Editor }) {
  useEditorTick(editor);
  if (!isInTable(editor.state)) return null;
  const align = columnAlign(editor.state);
  const press = (command: (state: Editor['state'], dispatch: Editor['view']['dispatch']) => boolean) => () => {
    command(editor.state, editor.view.dispatch);
    editor.view.focus();
  };
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  return (
    <div className="doc-editor-table" role="group" aria-label="Table">
      <button
        type="button"
        aria-label="Add column"
        title="Add a column after this one"
        onMouseDown={keep}
        onClick={press(addColumn)}
      >
        + Col
      </button>
      <button
        type="button"
        aria-label="Delete column"
        title="Delete this column"
        disabled={!canRemoveColumn(editor.state)}
        onMouseDown={keep}
        onClick={press(removeColumn)}
      >
        − Col
      </button>
      <button
        type="button"
        aria-label="Delete row"
        title="Delete this row (the head row and the last row stay)"
        disabled={!canRemoveRow(editor.state)}
        onMouseDown={keep}
        onClick={press(removeRow)}
      >
        − Row
      </button>
      {MOVES.map((m) => (
        <button
          key={m.name}
          type="button"
          aria-label={m.name}
          title={m.title}
          disabled={!m.can(editor.state)}
          onMouseDown={keep}
          onClick={press(m.run)}
        >
          {m.label}
        </button>
      ))}
      {ALIGNS.map((a) => (
        <button
          key={a.name}
          type="button"
          aria-label={a.name}
          title={a.name}
          // A column set to the alignment it already has goes back to none.
          aria-pressed={align === a.align}
          onMouseDown={keep}
          onClick={press(alignColumn(align === a.align ? null : a.align))}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}

/** The address for a link, asked for under the toolbar: http or https only, as a document's links are. */
function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const [address, setAddress] = useState(() => linkAt(editor));
  const [refused, setRefused] = useState(false);
  const done = () => {
    onDone();
    editor.commands.focus();
  };
  return (
    <form
      className="doc-editor-link"
      onSubmit={(e) => {
        e.preventDefault();
        if (setLink(editor, address)) done();
        else setRefused(true);
      }}
    >
      <input
        // biome-ignore lint/a11y/noAutofocus: it opens because the person asked for it, to be typed in
        autoFocus
        aria-label="Link address"
        placeholder="https://…  (empty takes the link off)"
        value={address}
        aria-invalid={refused}
        onChange={(e) => {
          setAddress(e.target.value);
          setRefused(false);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          // Esc closes this, not the document.
          e.stopPropagation();
          done();
        }}
      />
      <button type="submit">Apply</button>
      {refused && <span role="alert">Only an address starting with http:// or https://</span>}
    </form>
  );
}

/** Formatting taken off so the text could be saved, said until it's dismissed. */
function DroppedNotice({ marks, onDismiss }: { marks: string[]; onDismiss: () => void }) {
  return (
    <p className="doc-editor-notice" role="status">
      {droppedNotice(marks)}
      <button type="button" className="doc-editor-notice-dismiss" onClick={onDismiss}>
        OK
      </button>
    </p>
  );
}

export default function RichEditor(props: RichEditorProps) {
  const { body, onBody, onBlur, onUnreadable, onStuck, onWaiting, focusAt, handle, children } = props;
  const host = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [linking, setLinking] = useState(false);
  const [dropped, setDropped] = useState<string[] | null>(null);
  const editor = useRichEditor(host, {
    body,
    onBody,
    onBlur,
    onUnreadable,
    onDropped: setDropped,
    onStuck,
    onWaiting,
    onLink: () => setLinking(true),
  });
  // The editor's own focus waits a frame; taking focus now keeps keys typed straight after Enter out of the title.
  useImperativeHandle(
    handle,
    () => ({
      focus: (at) => {
        editor?.view.focus();
        editor?.commands.focus(at);
      },
    }),
    [editor],
  );
  // Only where the cursor starts, once the editor is there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (editor && focusAt) editor.commands.focus(focusAt);
  }, [editor]);
  // One stop for Tab, and the arrow keys along it.
  useEffect(() => (toolbar.current ? rovingToolbar(toolbar.current) : undefined), []);
  return (
    <div ref={root} className="doc-editor">
      <div ref={toolbar} className="doc-editor-toolbar" role="toolbar" aria-label="Formatting">
        {editor && <FormatButtons editor={editor} onLink={() => setLinking(true)} />}
        {editor && <TableButtons editor={editor} />}
        <span className="doc-editor-gap" />
        {children}
      </div>
      {linking && editor && <LinkField editor={editor} onDone={() => setLinking(false)} />}
      {dropped && <DroppedNotice marks={dropped} onDismiss={() => setDropped(null)} />}
      <div ref={host} className="doc-editor-host" />
      {editor && <TableGrips editor={editor} root={root.current} />}
    </div>
  );
}
