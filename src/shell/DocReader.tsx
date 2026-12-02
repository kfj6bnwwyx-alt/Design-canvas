import { type KeyboardEvent, type RefObject, useEffect, useRef } from 'react';
import { type DocInfo, docFile, MAX_DOC_TITLE } from '../shared/docs.ts';
import type { Doc } from './board.ts';
import { withoutTitleHeading } from './docCards.ts';
import { titleFieldValue, UNTITLED } from './docDraft.ts';
import type { RenameDoc } from './docRenaming.ts';
import { CloseIcon } from './icons.tsx';
import { Markdown } from './Markdown.tsx';
import { type DocEditorApi, type SaveState, useDocEditor } from './useDocEditor.ts';
import type { DocsApi } from './useDocs.ts';
import type { OpenDoc } from './useUiState.ts';
import './Docs.css';

const STATE_LABEL: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Unsaved',
  failed: 'Couldn’t save: still trying',
  gone: 'Not saved',
};

export interface DocReaderProps {
  open: OpenDoc;
  /** The documents' cards on the board. */
  cards: Doc[];
  docs: Pick<DocsApi, 'bySlug' | 'loaded' | 'save'>;
  /** Name a document's file after its new title. */
  onRename?: RenameDoc;
  onChange: (open: OpenDoc | null) => void;
}

/** The document a card shows, open over the board. It closes itself when its card leaves the board (undo, delete). */
export function DocReader({ open, cards, docs, onRename, onChange }: DocReaderProps) {
  const card = cards.find((d) => d.id === open.id);
  useEffect(() => {
    if (!card) onChange(null);
  }, [card, onChange]);
  if (!card) return null;
  return (
    <DocReaderView
      // A new editor for each card. Its file can be renamed while it's open, which the editor follows, keeping focus.
      key={card.id}
      slug={card.slug}
      info={docs.bySlug[card.slug]}
      missing={docs.loaded && !docs.bySlug[card.slug]}
      edit={open.edit}
      fresh={!!open.fresh}
      save={docs.save}
      rename={onRename}
      onEdit={(edit) => onChange({ id: open.id, edit })}
      onClose={() => onChange(null)}
    />
  );
}

interface ViewProps {
  slug: string;
  info: DocInfo | undefined;
  missing: boolean;
  edit: boolean;
  fresh: boolean;
  save: DocsApi['save'];
  rename?: RenameDoc;
  onEdit: (edit: boolean) => void;
  onClose: () => void;
}

/** Put focus back where it was when the reader opened, so the board's shortcuts work again. */
function useReturnFocus() {
  useEffect(() => {
    const before = document.activeElement;
    return () => {
      if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus();
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
  }, []);
}

function DocReaderView({ slug, info, missing, edit, fresh, save, rename, onEdit, onClose }: ViewProps) {
  const editor = useDocEditor(slug, info, save, rename);
  const dialog = useRef<HTMLElement>(null);
  const conflict = useRef<HTMLDivElement>(null);
  useReturnFocus();
  useEffect(() => {
    if (!edit) dialog.current?.focus();
  }, [edit]);

  const close = () => {
    // A choice about a newer file is waiting: closing would make it without asking.
    if (editor.draft?.elsewhere != null) return conflict.current?.querySelector('button')?.focus();
    editor.nameFile();
    onClose();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Nothing typed or pressed in here reaches the board's shortcuts.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const title = editor.draft?.title || info?.title || slug;

  return (
    <div className="doc-reader-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <article
        ref={dialog}
        className="doc-reader doc-page"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <ReaderBar slug={slug} edit={edit} state={editor.state} onEdit={onEdit} onClose={close} />
        {editor.draft?.elsewhere != null && <Conflict ref={conflict} editor={editor} />}
        {editor.state === 'gone' && <Gone editor={editor} canSave={!!rename} />}
        <div className="doc-reader-page">
          {/* Writing goes on while the file is briefly gone, as it is in the moment it's renamed: unmounting the
              writer there would put the cursor back in the title. */}
          {missing && !(edit && editor.draft) && editor.state !== 'gone' ? (
            <p className="doc-reader-empty">
              This document’s file is missing: <code>{docFile(slug)}</code>
            </p>
          ) : edit ? (
            <DocWriter editor={editor} fresh={fresh} />
          ) : (
            <DocRendered editor={editor} title={title} />
          )}
        </div>
      </article>
    </div>
  );
}

function ReaderBar({
  slug,
  edit,
  state,
  onEdit,
  onClose,
}: {
  slug: string;
  edit: boolean;
  state: SaveState;
  onEdit: (edit: boolean) => void;
  onClose: () => void;
}) {
  return (
    <header className="doc-reader-bar">
      <div className="doc-reader-modes" role="group" aria-label="Show">
        <button type="button" aria-pressed={!edit} onClick={() => onEdit(false)}>
          Read
        </button>
        <button type="button" aria-pressed={edit} onClick={() => onEdit(true)}>
          Edit
        </button>
      </div>
      <span className="doc-reader-file">{docFile(slug)}</span>
      <span className={`doc-reader-state${state === 'failed' ? ' is-failed' : ''}`} aria-live="polite">
        {STATE_LABEL[state]}
      </span>
      <button type="button" className="doc-reader-close" onClick={onClose} aria-label="Close" title="Close  Esc">
        <CloseIcon />
      </button>
    </header>
  );
}

/** The file went elsewhere while this was open: what's typed stays on screen until it's saved as a new document. */
function Gone({ editor, canSave }: { editor: DocEditorApi; canSave: boolean }) {
  return (
    <div className="doc-reader-conflict" role="alert">
      <p>This document was renamed or removed elsewhere, so what you typed here isn’t saved. It’s still here.</p>
      {canSave && (
        <button type="button" onClick={editor.saveAsNew} title="Make a new document of what you typed">
          Save as a new document
        </button>
      )}
    </div>
  );
}

function Conflict({ ref, editor }: { ref: RefObject<HTMLDivElement | null>; editor: DocEditorApi }) {
  return (
    <div ref={ref} className="doc-reader-conflict" role="alert">
      <p>This document changed elsewhere while you were writing.</p>
      <button type="button" onClick={editor.loadTheirs} title="Show the new version; what you typed here is dropped">
        Load the new version
      </button>
      <button type="button" onClick={editor.keepMine} title="Save what you typed over the new version">
        Keep mine
      </button>
    </div>
  );
}

function DocRendered({ editor, title }: { editor: DocEditorApi; title: string }) {
  const body = editor.draft ? withoutTitleHeading(editor.draft.body, title) : '';
  return (
    <>
      <h1 className="doc-reader-heading">{title}</h1>
      {body.trim() ? <Markdown text={body} /> : <p className="doc-reader-empty">Nothing written yet.</p>}
    </>
  );
}

function DocWriter({ editor, fresh }: { editor: DocEditorApi; fresh: boolean }) {
  const titleField = useRef<HTMLInputElement>(null);
  const textField = useRef<HTMLTextAreaElement>(null);
  const { draft } = editor;
  // A new document starts at its title, selected to be typed over; one being edited, at the end of its text.
  const startAtTitle = fresh || !draft?.title;
  // Only where the cursor starts: typing a title mustn't move it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    const text = textField.current;
    if (startAtTitle || !text) return titleField.current?.select();
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }, []);
  if (!draft) return <p className="doc-reader-empty">Loading…</p>;
  return (
    <>
      <input
        ref={titleField}
        className="doc-reader-title"
        aria-label="Title"
        // Letters typed while a new document was being made go here (`holdKeys`).
        data-held-keys=""
        placeholder={UNTITLED}
        value={titleFieldValue(draft.title)}
        maxLength={MAX_DOC_TITLE}
        onChange={(e) => editor.setTitle(e.target.value)}
        // Leaving the title, not each key, names the file after it.
        onBlur={editor.nameFile}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            textField.current?.focus();
          }
        }}
      />
      <textarea
        ref={textField}
        className="doc-reader-text"
        aria-label="Text, in Markdown"
        placeholder={'Write in Markdown: # a heading, - a list, **bold**, [a link](https://…)'}
        value={draft.body}
        spellCheck
        onChange={(e) => editor.setBody(e.target.value)}
        onBlur={editor.flush}
      />
    </>
  );
}
