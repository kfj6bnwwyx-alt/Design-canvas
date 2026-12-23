import { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { hasLoneCr } from '../../shared/lineEnds.ts';
import { useLatest } from '../useLatest.ts';
import { cleanDocument } from './cleanText.ts';
import { editorExtensions } from './extensions.ts';
import { applyFixes, type Fix, fixName } from './fixes.ts';
import { LaterCheck } from './laterCheck.ts';
import { cleanPastedHtml, markdownSlice, pastesAsMarkdown, sliceMarkdown } from './paste.ts';
import { editorSchema } from './schema.ts';
import {
  type ReadDoc,
  readDoc,
  type Sources,
  sourcesOf,
  WriteFault,
  type Written,
  writeDocument,
} from './sourceDoc.ts';
import { markStuck } from './stuckBlock.ts';

export interface RichEditorEvents {
  body: string;
  /** The Markdown after a change the person made; never called for what's only been read. */
  onBody: (body: string) => void;
  onBlur: () => void;
  /** The text can't be read as written, so it can't be edited formatted without risk: edit it as Markdown. */
  onUnreadable: (why: Unreadable) => void;
  /**
   * What the editor changed so the last change could be written (mark names, `cell`), said once for each spot; the
   * editor has made the change too (`fixes.ts`).
   */
  onDropped: (marks: string[]) => void;
  /** Whether the last change couldn't be written at all (a fault: it always can), so isn't saved. */
  onStuck: (stuck: boolean) => void;
  /** A change in a large block waits to be checked: how to have it checked now; null once it has been. */
  onWaiting: (flush: (() => void) | null) => void;
  onLink: () => void;
}

/** Why a text is edited as Markdown: a line that ends in a carriage return alone, or its size or complexity. */
export type Unreadable = 'line-ends' | 'complex';

const whyUnreadable = (body: string): Unreadable => (hasLoneCr(body) ? 'line-ends' : 'complex');

/** What the editor's document was read from, and the Markdown it last stood for. */
export interface Session {
  sources: Sources | null;
  body: string;
  /** A check that brings the editor in line with what was written is waiting to run. */
  fixing: boolean;
  /** The spots already told about (`spotOf`), so taking the same formatting off again isn't said again. */
  told: Set<string>;
  /** When each change is checked. */
  later?: LaterCheck;
}

function handlePaste(view: EditorView, event: ClipboardEvent): boolean {
  // Code and blocks kept as written take what's pasted as it is.
  if (view.state.selection.$from.parent.type.spec.code) return false;
  const text = event.clipboardData?.getData('text/plain') ?? '';
  const html = event.clipboardData?.getData('text/html') ?? '';
  if (!pastesAsMarkdown(text, html)) return false;
  const slice = markdownSlice(text, view.state.schema);
  if (!slice) return false;
  view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView().setMeta('uiEvent', 'paste'));
  return true;
}

/** Puts a newly read document in the editor, as one step undo doesn't take back: it's the file, not typing. */
function replaceDoc(editor: Editor, read: ReadDoc) {
  const { state, view } = editor;
  const tr = state.tr.replaceWith(0, state.doc.content.size, read.doc.content);
  view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true));
}

/** The document written, or the index of the top-level block it failed at (it shouldn't), -1 if not known. */
function written(doc: Editor['state']['doc'], sources: Sources): Written | number {
  try {
    return writeDocument(doc, sources);
  } catch (e) {
    return e instanceof WriteFault ? e.block : -1;
  }
}

/** Outlines the block a change couldn't be written at, or none, after the transaction that's running. */
function showStuck(editor: Editor, index: number | null) {
  queueMicrotask(() => {
    if (editor.isDestroyed) return;
    const tr = markStuck(editor.state, index);
    if (tr) editor.view.dispatch(index === null ? tr : tr.scrollIntoView());
    if (index === null) return;
    let pos = 0;
    for (let i = 0; i < index && i < editor.state.doc.childCount; i++) pos += editor.state.doc.child(i).nodeSize;
    (editor.view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
  });
}

/** A fix's spot: what was changed, and the text it was in, so the same one is told about once. */
function spotOf(doc: PmNode, fix: Fix): string {
  const $at = doc.resolve(Math.min(fix.from, doc.content.size));
  const name = fixName(fix);
  return `${name}|${$at.parent.textContent}|${fix.from - $at.start()}`;
}

/** The names of what the fixes change, at spots not told about yet; those spots are told about now. */
function untold(doc: PmNode, fixes: Fix[], told: Set<string>): string[] {
  const names = new Set<string>();
  for (const fix of fixes) {
    const spot = spotOf(doc, fix);
    if (told.has(spot)) continue;
    told.add(spot);
    names.add(fixName(fix));
  }
  return [...names];
}

/**
 * Brings the editor in line with what was written, so what's shown is what's saved: formatting that couldn't be written
 * taken off, a table cell made one line. After the change that made it, by writing the document as it is then (a
 * change since may need other fixes, or none), never while letters are being composed (an IME), and not as a step of
 * its own for undo.
 */
export function bringInLine(editor: Pick<Editor, 'isDestroyed' | 'state' | 'view'>, session: Session) {
  if (session.fixing) return;
  session.fixing = true;
  const run = () => {
    if (editor.isDestroyed || !session.sources) {
      session.fixing = false;
      return;
    }
    if (editor.view.composing) {
      editor.view.dom.addEventListener('compositionend', () => queueMicrotask(run), { once: true });
      return;
    }
    session.fixing = false;
    const out = written(editor.state.doc, session.sources);
    if (typeof out === 'number' || !out.fixes.length) return;
    editor.view.dispatch(applyFixes(editor.state.tr, out.fixes).setMeta('addToHistory', false));
  };
  queueMicrotask(run);
}

/** The document as it is now written as Markdown, and the outcome said: the text, what was changed, or a fault. */
function checkChange(e: Editor, events: RefObject<RichEditorEvents>, session: Session) {
  if (!session.sources) return;
  const out = written(e.state.doc, session.sources);
  const stuck = typeof out === 'number';
  events.current.onStuck(stuck);
  showStuck(e, stuck && out >= 0 ? out : null);
  // Not written: the last version that was stands, and counts as unsaved until a change can be.
  if (stuck) return;
  if (out.fixes.length) {
    bringInLine(e, session);
    const names = untold(e.state.doc, out.fixes, session.told);
    if (names.length) events.current.onDropped(names);
  }
  session.body = out.markdown;
  if (out.markdown !== events.current.body) events.current.onBody(out.markdown);
}

export function createEditor(
  element: HTMLElement,
  read: ReadDoc,
  events: RefObject<RichEditorEvents>,
  session: Session,
) {
  const editor = new Editor({
    element,
    extensions: editorExtensions({ onLink: () => events.current.onLink() }),
    content: read.doc.toJSON(),
    injectCSS: false,
    editorProps: {
      attributes: { class: 'md doc-reader-rich', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text' },
      handlePaste,
      transformPastedHTML: cleanPastedHtml,
      clipboardTextSerializer: (slice, view) => sliceMarkdown(slice, view.state.schema),
    },
    onUpdate: ({ editor: e }) => {
      if (session.sources) session.later?.changed(e.state.doc);
    },
    onBlur: () => events.current.onBlur(),
  });
  // What Markdown can't keep, out of what's shown; the file's blocks still map to their text, so they're kept as written.
  const clean = cleanDocument(editor.state);
  if (clean) editor.view.dispatch(clean.setMeta('addToHistory', false));
  session.sources = sourcesOf(editor.state.doc, read);
  session.later = new LaterCheck(
    editor.state.doc,
    () => checkChange(editor, events, session),
    (flush) => events.current.onWaiting(flush),
  );
  return editor;
}

/**
 * A Tiptap editor over a document's Markdown body, mounted in `host`. The body coming in from outside (the file changed
 * on disk or by Claude with nothing unsaved, *Load the new version*) replaces what's shown; the editor's own changes
 * come back through `onBody` as Markdown.
 */
export function useRichEditor(host: RefObject<HTMLElement | null>, events: RichEditorEvents): Editor | null {
  const [editor, setEditor] = useState<Editor | null>(null);
  const latest = useLatest(events);
  const session = useRef<Session>({ sources: null, body: events.body, fixing: false, told: new Set() });

  // The editor is made once, from the body as it was then; later bodies come in below.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    const element = host.current;
    const read = element ? readDoc(latest.current.body, editorSchema()) : null;
    if (!element || !read) return latest.current.onUnreadable(whyUnreadable(latest.current.body));
    session.current.body = latest.current.body;
    const made = createEditor(element, read, latest, session.current);
    setEditor(made);
    return () => {
      session.current.later?.flush();
      made.destroy();
      setEditor(null);
    };
  }, []);

  const { body } = events;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a body that differs from the editor's own matters
  useEffect(() => {
    if (!editor || body === session.current.body) return;
    const read = readDoc(body, editor.schema);
    if (!read) return latest.current.onUnreadable(whyUnreadable(body));
    // Nothing the replacing does is the person's change.
    session.current.sources = null;
    replaceDoc(editor, read);
    session.current.later?.replaced(editor.state.doc);
    latest.current.onStuck(false);
    Object.assign(session.current, { sources: sourcesOf(editor.state.doc, read), body });
  }, [editor, body]);

  return editor;
}
