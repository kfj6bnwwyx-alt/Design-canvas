import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import type { Doc } from '../model/board.ts';
import type { Thread } from '../shared/comment.ts';
import { selectedIn } from '../shared/docQuote.ts';
import { type DocInfo, docFile } from '../shared/docs.ts';
import { DocComments, type DocCommentsProps } from './DocComments.tsx';
import { withoutTitleHeading } from './docCards.ts';
import type { RenameDoc } from './docRenaming.ts';
import { namesFor, openOnDoc, UNPOSTED_CONFIRM } from './docThreads.ts';
import { DocWriter } from './editor/DocWriter.tsx';
import { STUCK_CONFIRM } from './editor/notices.ts';
import { keepTabIn } from './focusTrap.ts';
import { CloseIcon } from './icons.tsx';
import { useKeepFocus } from './keepFocus.ts';
import { Markdown } from './Markdown.tsx';
import { type DocEditorApi, type SaveState, useDocEditor } from './useDocEditor.ts';
import type { DocsApi } from './useDocs.ts';
import type { Trouble } from './useTrouble.ts';
import type { OpenDoc } from './useUiState.ts';
import './Docs.css';

const STATE_LABEL: Record<SaveState, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  unsaved: 'Unsaved',
  failed: 'Couldn’t save: still trying',
  gone: 'Not saved',
  stuck: 'Last change not saved: the outlined block',
};

/** Whether leaving the formatted text may go ahead: a change in it that couldn't be saved is asked about first. */
const mayLeave = (state: SaveState) => state !== 'stuck' || window.confirm(STUCK_CONFIRM);

interface DocReaderProps {
  open: OpenDoc;
  /** The documents' cards on the board. */
  cards: Doc[];
  docs: Pick<DocsApi, 'bySlug' | 'loaded' | 'save'>;
  /** Name a document's file after its new title. */
  onRename?: RenameDoc;
  /** What an action couldn't do while this is open: said inside the dialog, since the board's notices are behind it. */
  trouble?: Pick<Trouble, 'text' | 'dismiss'>;
  comments: ReaderComments;
  onChange: (open: OpenDoc | null) => void;
}

/** The board's comments, for those on the open document. */
interface ReaderComments {
  threads: Thread[];
  names: string[];
  commentOnDoc: (card: Doc, body: string) => Promise<unknown>;
  /** Show the threads on a card's document in the Comments panel. */
  showOnDoc: (cardId: string) => void;
}

/** The document a card shows, open over the board. It closes itself when its card leaves the board (undo, delete). */
export function DocReader({ open, cards, docs, onRename, trouble, comments, onChange }: DocReaderProps) {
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
      trouble={trouble}
      comments={{
        count: openOnDoc(comments.threads, card.slug),
        names: namesFor(card, comments.names),
        onPost: (body) => comments.commentOnDoc(card, body),
        onShow: () => comments.showOnDoc(card.id),
      }}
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
  trouble?: Pick<Trouble, 'text' | 'dismiss'>;
  comments: DocCommentsProps;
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

function DocReaderView({
  slug,
  info,
  missing,
  edit,
  fresh,
  save,
  rename,
  trouble,
  onEdit,
  onClose,
  ...rest
}: ViewProps) {
  const editor = useDocEditor(slug, info, save, rename);
  const dialog = useRef<HTMLElement>(null);
  const conflict = useRef<HTMLDivElement>(null);
  const unposted = useRef('');
  const page = useRef<HTMLDivElement>(null);
  // Its comments shown in the panel, which is then in use with it: the document no longer has the window to itself.
  const [beside, setBeside] = useState(false);
  useReturnFocus();
  useKeepFocus(dialog);
  useEffect(() => {
    if (!edit) dialog.current?.focus();
  }, [edit]);

  const close = () => {
    // A choice about a newer file is waiting: closing would make it without asking.
    if (editor.draft?.elsewhere != null) return conflict.current?.querySelector('button')?.focus();
    if (!mayLeave(editor.settle())) return;
    if (unposted.current && !window.confirm(UNPOSTED_CONFIRM)) return;
    editor.nameFile();
    onClose();
  };
  const show = (next: boolean) => {
    if (!next && edit && !mayLeave(editor.settle())) return;
    if (!next) editor.setStuck(false);
    onEdit(next);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Nothing typed or pressed in here reaches the board's shortcuts.
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
    // Tab goes round inside the document, never to the board's controls behind it (focusTrap.ts).
    if (dialog.current && keepTabIn(dialog.current, e)) e.preventDefault();
  };
  const title = editor.draft?.title || info?.title || slug;

  return (
    <div className="doc-reader-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <article
        ref={dialog}
        className="doc-reader doc-page"
        role="dialog"
        aria-modal={!beside}
        data-over-board
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <ReaderBar slug={slug} edit={edit} state={editor.state} onEdit={show} onClose={close}>
          {/* A file that isn't there has nothing to comment on by its name. */}
          {!missing && editor.state !== 'gone' && (
            <DocComments
              {...rest.comments}
              unposted={unposted}
              selected={() => selectedIn(page.current)}
              onShow={() => {
                setBeside(true);
                rest.comments.onShow();
              }}
            />
          )}
        </ReaderBar>
        {trouble?.text && <ReaderTrouble text={trouble.text} dismiss={trouble.dismiss} />}
        {editor.draft?.elsewhere != null && <Conflict ref={conflict} editor={editor} />}
        {editor.state === 'gone' && <Gone editor={editor} canSave={!!rename} />}
        <div ref={page} className="doc-reader-page">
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
  children,
}: {
  slug: string;
  edit: boolean;
  state: SaveState;
  onEdit: (edit: boolean) => void;
  onClose: () => void;
  children: ReactNode;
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
      <span
        className={`doc-reader-state${state === 'failed' || state === 'stuck' ? ' is-failed' : ''}`}
        aria-live="polite"
      >
        {STATE_LABEL[state]}
      </span>
      {children}
      <button type="button" className="doc-reader-close" onClick={onClose} aria-label="Close" title="Close  Esc">
        <CloseIcon />
      </button>
    </header>
  );
}

/** What an action couldn't do, said in the dialog: Tab reaches its Dismiss here, and it goes by itself after a while. */
function ReaderTrouble({ text, dismiss }: { text: string; dismiss: () => void }) {
  return (
    <div className="doc-reader-conflict" role="alert">
      <p>{text}</p>
      <button type="button" onClick={dismiss}>
        Dismiss
      </button>
    </div>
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
