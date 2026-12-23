// A document open for writing: its title, and its text, formatted (`RichEditor.tsx`, loaded when first needed) or as
// Markdown (Source). Both edit the same body, so switching either way loses nothing. A text that can't be shown
// formatted without risk (too long or complex to read in time) opens as Markdown.

import { Component, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { MAX_DOC_TITLE } from '../../shared/docs.ts';
import { asTyped, fromTyped } from '../../shared/lineEnds.ts';
import { titleFieldValue, UNTITLED } from '../docDraft.ts';
import type { DocEditorApi } from '../useDocEditor.ts';
import { STUCK_CONFIRM } from './notices.ts';
import type { RichHandle } from './RichEditor.tsx';
import type { Unreadable } from './useRichEditor.ts';

const RichEditor = lazy(() => import('./RichEditor.tsx'));

type Mode = 'rich' | 'source';

const UNREADABLE: Record<Unreadable, string> = {
  complex: 'This document is edited as Markdown: it’s too long or complex to show formatted without risk.',
  'line-ends':
    'This document is edited as Markdown: it has a line ending of a carriage return alone, which becomes a line feed.',
};
const NOT_LOADED = 'The formatted editor didn’t load, so this is the Markdown.';

/** If the editor's code fails to load or draw, the Markdown is edited instead of the board breaking. */
class LoadGuard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onFail();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function SourceButton({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }) {
  return (
    <button
      type="button"
      className="doc-editor-source"
      aria-pressed={mode === 'source'}
      title={mode === 'source' ? 'Show the text formatted' : 'Edit the Markdown itself'}
      onClick={() => onMode(mode === 'source' ? 'rich' : 'source')}
    >
      Source
    </button>
  );
}

interface SourceTextProps {
  body: string;
  focus: boolean;
  onBody: (body: string) => void;
  onBlur: () => void;
  field: React.RefObject<HTMLTextAreaElement | null>;
}

function SourceText({ body, focus, onBody, onBlur, field }: SourceTextProps) {
  // Only where the cursor starts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    const text = field.current;
    if (!focus || !text) return;
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }, []);
  return (
    <textarea
      ref={field}
      className="doc-reader-text"
      aria-label="Text, in Markdown"
      placeholder={'Write in Markdown: # a heading, - a list, **bold**, [a link](https://…)'}
      value={asTyped(body)}
      spellCheck
      onChange={(e) => onBody(fromTyped(e.target.value, body))}
      onBlur={onBlur}
    />
  );
}

interface TitleFieldProps {
  editor: DocEditorApi;
  field: React.RefObject<HTMLInputElement | null>;
  onEnter: () => void;
}

function TitleField({ editor, field, onEnter }: TitleFieldProps) {
  return (
    <input
      ref={field}
      className="doc-reader-title"
      aria-label="Title"
      // Letters typed while a new document was being made go here (`holdKeys`).
      data-held-keys=""
      placeholder={UNTITLED}
      value={titleFieldValue(editor.draft?.title ?? '')}
      maxLength={MAX_DOC_TITLE}
      onChange={(e) => editor.setTitle(e.target.value)}
      // Leaving the title, not each key, names the file after it.
      onBlur={editor.nameFile}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
}

export interface DocWriterProps {
  editor: DocEditorApi;
  /** A new document: it starts at its title. */
  fresh: boolean;
}

export function DocWriter({ editor, fresh }: DocWriterProps) {
  const title = useRef<HTMLInputElement>(null);
  const rich = useRef<RichHandle>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<Mode>('rich');
  const [notice, setNotice] = useState<string | null>(null);
  // Where the cursor goes when the text is ready: its end for a document being edited, its start after the title.
  // A new document starts at its title, selected to be typed over; one being edited, at the end of its text.
  const [startAtTitle] = useState(() => fresh || !editor.draft?.title);
  const [focusAt, setFocusAt] = useState<'start' | 'end' | null>(startAtTitle ? null : 'end');
  // biome-ignore lint/correctness/useExhaustiveDependencies: only where the cursor starts
  useEffect(() => {
    if (startAtTitle) title.current?.select();
  }, []);
  const { draft } = editor;
  if (!draft) return <p className="doc-reader-empty">Loading…</p>;

  const toSource = (why: string | null) => {
    setMode('source');
    setNotice(why);
  };
  const switchTo = (next: Mode) => {
    // Source shows the last text saved: a change that couldn't be would be lost.
    if (editor.settle() === 'stuck' && !window.confirm(STUCK_CONFIRM)) return;
    if (next === 'source') editor.setStuck(false);
    setNotice(null);
    setFocusAt('end');
    setMode(next);
  };
  const intoText = () => {
    if (mode === 'source') return text.current?.focus();
    if (rich.current) rich.current.focus('start');
    else setFocusAt('start');
  };
  const sourceButton = <SourceButton mode={mode} onMode={switchTo} />;

  return (
    <>
      <TitleField editor={editor} field={title} onEnter={intoText} />
      {mode === 'rich' ? (
        <LoadGuard onFail={() => toSource(NOT_LOADED)}>
          <Suspense fallback={<p className="doc-reader-empty">Loading the editor…</p>}>
            <RichEditor
              body={draft.body}
              onBody={editor.setBody}
              onBlur={editor.flush}
              onUnreadable={(why) => toSource(UNREADABLE[why])}
              onStuck={editor.setStuck}
              onWaiting={editor.setWaiting}
              focusAt={focusAt}
              handle={rich}
            >
              {sourceButton}
            </RichEditor>
          </Suspense>
        </LoadGuard>
      ) : (
        <div className="doc-editor">
          <div className="doc-editor-toolbar" role="toolbar" aria-label="Formatting">
            <span className="doc-editor-gap" />
            {sourceButton}
          </div>
          {notice && <p className="doc-editor-notice">{notice}</p>}
          <SourceText
            body={draft.body}
            focus={focusAt !== null}
            onBody={editor.setBody}
            onBlur={editor.flush}
            field={text}
          />
        </div>
      )}
    </>
  );
}
