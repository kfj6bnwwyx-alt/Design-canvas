import type { Note } from '../model/board.ts';
import { type NoteRun, toggleBold } from '../model/notes.ts';

interface NoteProps {
  note: Note;
  /** Being written: Bold acts on the text selected in it. */
  editing: boolean;
  onRuns: (runs: NoteRun[]) => void;
  onEdit: () => void;
  /** A copy beside it, or why there can't be one now (duplicates.ts). */
  onDuplicate: (() => void) | string;
  onDelete: () => void;
}

/** Properties of the selected note. */
export function NotePanel({ note, editing, onRuns, onEdit, onDuplicate, onDelete }: NoteProps) {
  return (
    <section className="selection">
      <header className="sel-head">
        <span className="sel-name">Note</span>
      </header>
      <div className="group">
        <h3>Text</h3>
        <button
          type="button"
          className="text-btn"
          // Keep the selection in the note being written.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (editing ? document.execCommand('bold') : onRuns(toggleBold(note.runs)))}
          disabled={!editing && !note.runs.length}
          title={editing ? 'Bold the selected text  ⌘B' : 'Bold the whole note, or back to regular'}
        >
          <b>Bold</b>
        </button>
        <p className="hint">While writing, select text and press ⌘B.</p>
      </div>
      <footer className="panel-foot">
        <button type="button" className="text-btn" onClick={onEdit} title="Double-click the note">
          Edit text
        </button>
        <button
          type="button"
          className="text-btn"
          onClick={() => typeof onDuplicate === 'function' && onDuplicate()}
          disabled={typeof onDuplicate === 'string'}
          title={typeof onDuplicate === 'string' ? onDuplicate : 'Copy this note beside it  ⌘D'}
        >
          Duplicate
        </button>
        <button type="button" className="text-btn danger" onClick={onDelete} title="Delete note  ⌫">
          Delete note
        </button>
      </footer>
    </section>
  );
}
