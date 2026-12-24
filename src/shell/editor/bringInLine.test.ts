import type { Editor } from '@tiptap/core';
import { EditorState, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { editorSchema } from './schema.ts';
import { readDoc, sourcesOf } from './sourceDoc.ts';
import { bringInLine, type Session } from './useRichEditor.ts';

const schema = editorSchema();
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An editor as `bringInLine` sees it, showing `body` with `edit` made, and the transactions it was sent. */
function editorFor(body: string, edit: (state: EditorState) => EditorState) {
  const read = readDoc(body, schema);
  if (!read) throw new Error('not read');
  const sent: Transaction[] = [];
  const editor = {
    isDestroyed: false,
    state: edit(EditorState.create({ doc: read.doc, schema })),
    view: {
      composing: false,
      dom: new EventTarget(),
      dispatch: (tr: Transaction) => {
        sent.push(tr);
        editor.state = editor.state.apply(tr);
      },
    },
  };
  const session: Session = { sources: sourcesOf(read.doc, read), body, fixing: false, told: new Set() };
  return { editor, session, sent, asEditor: editor as unknown as Pick<Editor, 'isDestroyed' | 'state' | 'view'> };
}

/** A link to an address that's refused put on `npm`: it can't be written, so it comes off. */
const badLink = (state: EditorState) =>
  state.apply(state.tr.addMark(1, 4, schema.marks.link.create({ href: 'javascript:alert(1)' })));
const BODY = '`npm`s\n';

describe('bringing the editor in line with what was written', () => {
  it('takes formatting Markdown can’t hold off, as no step of its own for undo', async () => {
    const { editor, session, sent, asEditor } = editorFor(BODY, badLink);
    bringInLine(asEditor, session);
    await tick();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.getMeta('addToHistory')).toBe(false);
    expect(editor.state.doc.firstChild?.toString()).toBe('paragraph(code("npm"), "s")');
  });

  it('waits while letters are being composed, then runs', async () => {
    const { editor, session, sent, asEditor } = editorFor(BODY, badLink);
    editor.view.composing = true;
    bringInLine(asEditor, session);
    await tick();
    expect(sent).toHaveLength(0);
    editor.view.composing = false;
    editor.view.dom.dispatchEvent(new Event('compositionend'));
    await tick();
    expect(sent).toHaveLength(1);
  });

  it('checks the document as it is when it runs, so a change made first is not undone or skipped', async () => {
    const { editor, session, sent, asEditor } = editorFor(BODY, badLink);
    bringInLine(asEditor, session);
    // The person takes the link off themselves before the check runs: nothing is left to do.
    editor.state = editor.state.apply(editor.state.tr.removeMark(1, 4, schema.marks.link));
    await tick();
    expect(sent).toHaveLength(0);
    // And a later change that needs it is still brought in line.
    editor.state = badLink(editor.state);
    bringInLine(asEditor, session);
    await tick();
    expect(sent).toHaveLength(1);
  });
});
