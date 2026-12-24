// @vitest-environment happy-dom
import { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { afterEach, describe, expect, it } from 'vitest';
import { editorExtensions } from './extensions.ts';
import { FORMATS } from './formatting.ts';
import { type ReadDoc, readDoc, sourcesOf, writeDocument } from './sourceDoc.ts';

let ed: Editor;
afterEach(() => ed.destroy());

/** The Markdown after something is done in the editor with the caret right before `at`. */
function markdownAfter(body: string, at: string, act: () => void): string {
  ed = new Editor({ extensions: editorExtensions({ onLink: () => {} }) });
  const read = readDoc(body, ed.schema) as ReadDoc;
  ed.commands.setContent(read.doc.toJSON());
  const sources = sourcesOf(ed.state.doc, read);
  let pos = -1;
  ed.state.doc.descendants((node, p) => {
    const i = node.isText ? (node.text ?? '').indexOf(at) : -1;
    if (pos < 0 && i >= 0) pos = p + i;
  });
  ed.commands.setTextSelection(pos);
  act();
  return writeDocument(ed.state.doc, sources).markdown;
}

// A real press: `keyboardShortcut` plays the steps of a key again one by one, each moved past the ones before.
const key = (name: string) => () => {
  const [first, second] = name.split('-');
  const press = { key: second ?? first, shiftKey: !!second, bubbles: true, cancelable: true };
  ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', press));
};
const press = (name: string) => () => {
  FORMATS.find((f) => f.name === name)?.run(ed);
};

const MIXED = '- [ ] one\n- two\n- [x] three\n';

describe('a list of tasks and plain items', () => {
  it.each([
    ['a plain item under a task', 'two', '- [ ] one\n  - two\n- [x] three\n'],
    ['a task under a plain item', 'three', '- [ ] one\n- two\n  - [x] three\n'],
  ])('Tab moves in %s', (_, at, out) => {
    expect(markdownAfter(MIXED, at, key('Tab'))).toBe(out);
  });

  it.each([
    ['two', '- [ ] one\n\ntwo\n\n- [x] three\n'],
    ['three', '- [ ] one\n- two\n\nthree\n'],
  ])('Shift+Tab takes %j out, and the others stay as they were', (at, out) => {
    expect(markdownAfter(MIXED, at, key('Shift-Tab'))).toBe(out);
  });

  it('Shift+Tab moves a nested item out beside its kind, taking those after it along', () => {
    const nested = '- a\n  - [ ] b\n  - c\n  - [x] d\n';
    expect(markdownAfter(nested, 'c', key('Shift-Tab'))).toBe('- a\n  - [ ] b\n- c\n  - [x] d\n');
  });

  it('Shift+Tab moves a task under a plain item out beside it, still a task', () => {
    expect(markdownAfter('- a\n  - [x] b\n- c\n', 'b', key('Shift-Tab'))).toBe('- a\n- [x] b\n- c\n');
  });

  it('Enter starts another item of the same kind', () => {
    expect(markdownAfter(MIXED, 'two', key('Enter')).split('\n')).toHaveLength(4);
    expect(markdownAfter('- [ ] one\n- two x\n', 'x', key('Enter'))).toBe('- [ ] one\n- two\n- x\n');
    expect(markdownAfter('- one\n- [ ] two x\n', 'x', key('Enter'))).toBe('- one\n- [ ] two\n- [ ] x\n');
  });

  it.each([
    ['- one\n- [ ] two\n\nafter\n', '- one\n- [ ] twoafter\n'],
    ['- [ ] one\n- two\n\nafter\n', '- [ ] one\n- twoafter\n'],
    ['- a\n- [ ] b\n  - c\n\nafter\n', '- a\n- [ ] b\n  - cafter\n'],
  ])('Backspace after it joins its last item, whichever kind: %j', (body, out) => {
    expect(markdownAfter(body, 'after', key('Backspace'))).toBe(out);
  });
});

describe('choosing a kind of list', () => {
  it.each([
    ['Checklist', MIXED, '- [ ] one\n- [ ] two\n- [x] three\n'],
    ['Bulleted list', MIXED, '- one\n- two\n- three\n'],
    ['Numbered list', MIXED, '1. one\n2. two\n3. three\n'],
    ['Checklist', '- one\n- two\n', '- [ ] one\n- [ ] two\n'],
    ['Checklist', '- one\n- two\n  1. in\n', '- [ ] one\n- [ ] two\n  - [ ] in\n'],
    ['Checklist', '3. one\n4. two\n', '- [ ] one\n- [ ] two\n'],
    ['Numbered list', '1. [ ] one\n2. two\n', '1. one\n2. two\n'],
    ['Numbered list', '- [ ] one\n- [x] two\n', '1. one\n2. two\n'],
    ['Numbered list', '- one\n- two\n', '1. one\n2. two\n'],
    ['Bulleted list', '1. one\n2. two\n', '- one\n- two\n'],
  ])('%s makes every item of %j that kind', (name, body, out) => {
    expect(markdownAfter(body, 'two', press(name))).toBe(out);
  });

  it('chosen again takes the item out, as before', () => {
    expect(markdownAfter('- [ ] one\n- [ ] two\n', 'two', press('Checklist'))).toBe('- [ ] one\n\ntwo\n');
    expect(markdownAfter('- one\n- two\n', 'two', press('Bulleted list'))).toBe('- one\n\ntwo\n');
  });

  it('keeps the caret where it was, and is one step to undo', () => {
    markdownAfter(MIXED, 'two', () => {
      ed.view.dispatch(closeHistory(ed.state.tr));
      press('Checklist')();
    });
    const { $from } = ed.state.selection;
    expect([$from.parent.textContent, $from.parentOffset]).toEqual(['two', 0]);
    ed.commands.undo();
    expect(ed.state.doc.child(0).child(1).type.name).toBe('listItem');
  });
});

it('`[ ] ` typed starts a list of bullets, not of numbers', () => {
  const out = markdownAfter('x\n\ny\n', 'y', () => {
    for (const ch of '[ ] ') {
      const { from, to } = ed.state.selection;
      if (!ed.view.someProp('handleTextInput', (f) => f(ed.view, from, to, ch, () => ed.state.tr)))
        ed.view.dispatch(ed.state.tr.insertText(ch, from, to));
    }
  });
  expect(out).toBe('x\n\n- [ ] y\n');
});

describe('the task item button', () => {
  it.each([
    ['- one\n- two\n', 'two', '- one\n- [ ] two\n'],
    ['- [ ] one\n- two\n- [x] three\n', 'two', '- [ ] one\n- [ ] two\n- [x] three\n'],
    ['- [ ] one\n- [x] two\n', 'two', '- [ ] one\n- two\n'],
    ['- [ ] one\n', 'one', '- one\n'],
    ['1. one\n2. two\n', 'two', '1. one\n2. [ ] two\n'],
    ['1. [ ] one\n2. [x] two\n', 'two', '1. [ ] one\n2. two\n'],
    ['- a\n  - b\n  - c\n', 'c', '- a\n  - b\n  - [ ] c\n'],
  ])('turns only the caret’s item of %j into a task and back', (body, at, out) => {
    expect(markdownAfter(body, at, press('Task item'))).toBe(out);
  });

  it('can only be used in a list, and says whether the item is a task', () => {
    const format = FORMATS.find((f) => f.name === 'Task item');
    const state = (body: string, at: string) => {
      markdownAfter(body, at, () => {});
      return [format?.can?.(ed), format?.isOn(ed)];
    };
    expect(state('plain\n', 'plain')).toEqual([false, false]);
    ed.destroy();
    expect(state('- [ ] one\n- two\n', 'one')).toEqual([true, true]);
    ed.destroy();
    expect(state('- [ ] one\n- two\n', 'two')).toEqual([true, false]);
  });

  it('keeps the caret where it was, and is one step to undo', () => {
    markdownAfter('- one\n- two\n', 'two', () => {
      ed.view.dispatch(closeHistory(ed.state.tr));
      press('Task item')();
    });
    const { $from } = ed.state.selection;
    expect([$from.parent.textContent, $from.parentOffset]).toEqual(['two', 0]);
    ed.commands.undo();
    expect(ed.state.doc.child(0).type.name).toBe('bulletList');
  });
});
