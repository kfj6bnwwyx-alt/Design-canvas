// @vitest-environment happy-dom
// Characters Markdown can't keep or show (NUL, control characters, a byte-order mark) never get into the editor's
// document, however they come: pasted as text or HTML, dropped, typed, or in a document put in from elsewhere. A file
// that has them still opens, and its blocks nobody changes are written back byte for byte.

import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanDocument, hasStray } from './cleanText.ts';
import { editorExtensions } from './extensions.ts';
import { cleanPastedHtml } from './paste.ts';
import { editorSchema } from './schema.ts';
import { meaning, readDoc, sourcesOf, writeDocument } from './sourceDoc.ts';

const made: Editor[] = [];
afterEach(() => {
  for (const ed of made.splice(0)) ed.destroy();
});

function open(body: string) {
  const element = document.createElement('div');
  document.body.append(element);
  const read = readDoc(body, editorSchema());
  if (!read) throw new Error('not read');
  const ed = new Editor({
    element,
    extensions: editorExtensions({ onLink: () => {} }),
    content: read.doc.toJSON(),
    injectCSS: false,
    editorProps: { transformPastedHTML: cleanPastedHtml },
  });
  made.push(ed);
  // As `useRichEditor` opens a file: what it can't keep taken out of what's shown, before its sources are noted.
  const tr = cleanDocument(ed.state);
  if (tr) ed.view.dispatch(tr.setMeta('addToHistory', false));
  return { ed, sources: sourcesOf(ed.state.doc, read) };
}

const strayIn = (ed: Editor) => hasStray(ed.state.doc.textContent);

/** The caret at the end of the document's last text block. */
const atEnd = (ed: Editor) => ed.commands.setTextSelection(ed.state.doc.content.size - 1);

const PASTED = [
  '﻿Notes from the file',
  'see https://example.com\u001b[0m done',
  'a\u0000b',
  'www.b\u0001',
  'http://\u0001',
  'go www.x.com\u007f and \u0085',
  'one two',
];

describe('characters Markdown can’t keep', () => {
  it.each(PASTED)('are taken out of pasted text: %j', (text) => {
    const { ed, sources } = open('Hello\n');
    atEnd(ed);
    ed.commands.keyboardShortcut('Enter');
    ed.view.pasteText(text);
    expect(strayIn(ed)).toBe(false);
    const written = writeDocument(ed.state.doc, sources);
    expect(written.fixes).toEqual([]);
    // An address reads back as a link of itself, which means the same (`meaning`).
    const back = readDoc(written.markdown, ed.schema)?.doc;
    expect(back && meaning(back)).toBe(meaning(ed.state.doc));
  });

  it.each(PASTED)('are taken out of pasted HTML: %j', (text) => {
    const { ed } = open('Hello\n');
    atEnd(ed);
    ed.view.pasteHTML(`<p>${text}</p>`);
    expect(strayIn(ed)).toBe(false);
  });

  it.each(PASTED)('are taken out of what’s typed or put in by a command: %j', (text) => {
    const { ed } = open('Hello\n');
    atEnd(ed);
    ed.view.dispatch(ed.state.tr.insertText(text));
    expect(strayIn(ed)).toBe(false);
    ed.commands.insertContent({ type: 'paragraph', content: [{ type: 'text', text }] });
    expect(strayIn(ed)).toBe(false);
  });

  it('are taken out of a document put in from elsewhere', () => {
    const { ed } = open('Hello\n');
    const read = readDoc('Intro\n\nx\u0001y and a\u0000b\n', ed.schema);
    ed.view.dispatch(ed.state.tr.replaceWith(0, ed.state.doc.content.size, read?.doc.content ?? []));
    expect(strayIn(ed)).toBe(false);
  });

  it.each([
    ['a byte-order mark at the start', '﻿Notes\n\nNext *one*.\n'],
    ['a byte-order mark starting a later block', 'Intro\n\n﻿Notes\n'],
    ['NUL', 'a\u0000b\n\nNext\n'],
    ['a control character after an address', 'see https://e.com\u001b[0m done\n\nNext\n'],
    ['a control character', 'x\u0001y\n\nNext\n'],
  ])('a file with %s opens, and is written back byte for byte with nothing changed', (_, body) => {
    const { ed, sources } = open(body);
    expect(strayIn(ed)).toBe(false);
    expect(writeDocument(ed.state.doc, sources).markdown).toBe(body);
  });

  it('a file with a control character, its block changed, is written without it', () => {
    const { ed, sources } = open('x\u0001y\n\nNext\n');
    ed.commands.setTextSelection(2);
    ed.commands.insertContent('z');
    const out = writeDocument(ed.state.doc, sources);
    expect(out.markdown).toBe('xzy\n\nNext\n');
  });

  /** A new paragraph typed at the end, a key at a time. */
  const typeNew = (ed: Editor, text: string) => {
    atEnd(ed);
    ed.commands.keyboardShortcut('Enter');
    for (const ch of text) ed.view.dispatch(ed.state.tr.insertText(ch));
  };
  const ESC = String.fromCharCode(0x1b);
  const BOM = String.fromCharCode(0xfeff);

  it.each([
    ['a control character', `a${ESC}b\n\nthird\n`, 'ab', `a${ESC}b\n\nthird\n\nab\n`],
    ['a byte-order mark', `Hello${BOM} world\n\nthird\n`, 'Hello world', `Hello${BOM} world\n\nthird\n\nHello world\n`],
  ])('a block typed to match one that had %s is written as typed, not as that one was', (_, body, typed, out) => {
    const { ed, sources } = open(body);
    typeNew(ed, typed);
    expect(writeDocument(ed.state.doc, sources).markdown).toBe(out);
  });

  it('a block that had a stray character, changed and changed back, is written without it', () => {
    const { ed, sources } = open(`a${ESC}b\n\nab\n\nthird\n`);
    // The second `ab` changed and put back by undo, then the third block typed in.
    ed.commands.setTextSelection(6);
    ed.commands.insertContent('z');
    ed.commands.undo();
    const third = ed.state.doc.content.size - 1;
    ed.commands.setTextSelection(third);
    ed.commands.insertContent('!');
    const md = writeDocument(ed.state.doc, sources).markdown;
    expect(md.split('\n\n').slice(1)).toEqual(['ab', 'third!\n']);
  });

  describe('a file’s byte-order mark', () => {
    const body = `${BOM}Notes\n\nNext\n`;

    it('stays at its start when the first block is changed', () => {
      const { ed, sources } = open(body);
      ed.commands.setTextSelection(1);
      ed.commands.insertContent('My ');
      expect(writeDocument(ed.state.doc, sources).markdown).toBe(`${BOM}My Notes\n\nNext\n`);
    });

    it('stays at its start when the first block is deleted', () => {
      const { ed, sources } = open(body);
      ed.view.dispatch(ed.state.tr.delete(0, ed.state.doc.child(0).nodeSize));
      expect(writeDocument(ed.state.doc, sources).markdown).toBe(`${BOM}Next\n`);
    });

    it('stays at the start of a file of nothing else, typed into', () => {
      const { ed, sources } = open(BOM);
      ed.commands.setTextSelection(1);
      ed.commands.insertContent('Z');
      expect(writeDocument(ed.state.doc, sources).markdown).toBe(`${BOM}Z`);
    });
  });
});
