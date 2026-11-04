import { memo, type PointerEvent, useEffect, useLayoutEffect, useRef } from 'react';
import { useAgentName } from './agentName.ts';
import { NOTE_ANGLE, NOTE_SIZE, type Note } from './board.ts';
import { type NoteRun, runsFromDom } from './notes.ts';

/** Report an element's height as its text makes it grow, for lines that end at its edge. */
function useReportHeight(id: string, onHeight: (id: string, height: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => onHeight(id, el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [id, onHeight]);
  return ref;
}

/** What a note tells the board. One object for the board's whole life, so a note redraws only for what it shows. */
export interface NoteEvents {
  onPointerDown: (e: PointerEvent<HTMLElement>, note: Note) => void;
  onEdit: (id: string | null) => void;
  onChange: (id: string, runs: NoteRun[]) => void;
  onHideFromAI: (id: string, hidden: boolean) => void;
  onHeight: (id: string, height: number) => void;
}

interface Props {
  note: Note;
  selected: boolean;
  linkTarget: boolean;
  editing: boolean;
  events: NoteEvents;
}

/** A note on the canvas: tilted and in its own colour, so it reads as a note and not as part of the design. */
export const NoteCard = memo(function NoteCard({ note, selected, linkTarget, editing, events }: Props) {
  const agent = useAgentName();
  const ref = useReportHeight(note.id, events.onHeight);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a canvas object moved by pointer; its actions are in the panel and on the keyboard
    <div
      ref={ref}
      className={`note${selected ? ' is-selected' : ''}${linkTarget ? ' is-link-target' : ''}`}
      style={{
        left: note.x,
        top: note.y,
        width: NOTE_SIZE.width,
        minHeight: NOTE_SIZE.height,
        transform: `rotate(${NOTE_ANGLE}deg)`,
      }}
      onPointerDown={(e) => events.onPointerDown(e, note)}
      onDoubleClick={() => events.onEdit(note.id)}
    >
      {editing ? (
        <NoteEditor
          runs={note.runs}
          onChange={(runs) => events.onChange(note.id, runs)}
          onDone={() => events.onEdit(null)}
        />
      ) : note.runs.length ? (
        <p>
          {note.runs.map((r, i) =>
            // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional and redrawn whole
            r.bold ? <b key={i}>{r.text}</b> : <span key={i}>{r.text}</span>,
          )}
        </p>
      ) : (
        <p className="empty">Double-click to write</p>
      )}
      <label
        className="note-hide"
        title={`Keep this note, and the lines attached to it, from ${agent}`}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        Hide from AI
        <input
          type="checkbox"
          checked={!!note.hiddenFromAI}
          onChange={(e) => events.onHideFromAI(note.id, e.target.checked)}
          // After a click, canvas shortcuts go back to working (a focused input keeps them).
          onClick={(e) => e.detail > 0 && e.currentTarget.blur()}
        />
      </label>
    </div>
  );
});

/** Rich text, as in a document: ⌘B bolds the selection. React leaves its contents alone while it's open. */
function NoteEditor({
  runs,
  onChange,
  onDone,
}: {
  runs: NoteRun[];
  onChange: (runs: NoteRun[]) => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initial = useRef(runs);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    for (const run of initial.current) {
      if (run.bold) el.appendChild(document.createElement('b')).textContent = run.text;
      else el.append(run.text);
    }
    el.focus();
    const caret = getSelection();
    caret?.selectAllChildren(el);
    caret?.collapseToEnd();
  }, []);

  return (
    <div
      ref={ref}
      role="textbox"
      tabIndex={0}
      aria-multiline="true"
      aria-label="Note"
      contentEditable
      suppressContentEditableWarning
      className="note-editor"
      onInput={(e) => onChange(runsFromDom(e.currentTarget))}
      onBlur={onDone}
      onPaste={(e) => {
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
      onDrop={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.blur();
        // One kind of emphasis: the browser's italic and underline wouldn't survive saving.
        else if ((e.metaKey || e.ctrlKey) && /^[iu]$/i.test(e.key)) e.preventDefault();
        else if (e.key === 'Enter') {
          e.preventDefault();
          document.execCommand('insertLineBreak');
        }
      }}
    />
  );
}
