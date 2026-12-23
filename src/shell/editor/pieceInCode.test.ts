// @vitest-environment happy-dom
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { editorExtensions } from './extensions.ts';
import { editorSchema } from './schema.ts';
import { readDoc } from './sourceDoc.ts';

let made: Editor | null = null;
afterEach(() => made?.destroy());

function open(body: string): Editor {
  const element = document.createElement('div');
  document.body.append(element);
  const content = readDoc(body, editorSchema())?.doc.toJSON();
  made = new Editor({ element, extensions: editorExtensions({ onLink: () => {} }), content, injectCSS: false });
  return made;
}

const LINE = 'a <b><i>x</i></b> z';

describe('a line with raw HTML in it that becomes code', () => {
  it('keeps the HTML as its characters, in their order, and undo gives the line back', () => {
    const ed = open(`${LINE}\n`);
    const was = ed.state.doc.firstChild?.toString();
    ed.commands.toggleCodeBlock();
    expect(ed.state.doc.firstChild?.type.name).toBe('codeBlock');
    expect(ed.state.doc.firstChild?.textContent).toBe(LINE);
    ed.commands.undo();
    expect(ed.state.doc.firstChild?.toString()).toBe(was);
  });

  it.each([
    ['a code block', '```\ncode\n```', 'code'],
    ['a block kept as written', '<div>x</div>', '<div>x</div>'],
  ])('keeps it when joined to %s', (_, block, text) => {
    const ed = open(`${block}\n\n${LINE}\n`);
    ed.commands.setTextSelection((ed.state.doc.firstChild?.nodeSize ?? 0) - 1);
    ed.commands.keyboardShortcut('Delete');
    expect(ed.state.doc.firstChild?.textContent).toBe(`${text}${LINE}`);
  });

  it('stays gone when it is deleted by itself', () => {
    const ed = open('a <br> z\n');
    ed.commands.setNodeSelection(3);
    ed.commands.deleteSelection();
    expect(ed.state.doc.textContent).toBe('a  z');
  });
});
