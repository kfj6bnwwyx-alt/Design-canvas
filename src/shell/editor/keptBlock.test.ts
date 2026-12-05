import { chainCommands, deleteSelection, joinBackward, joinForward, selectNodeBackward } from '@tiptap/pm/commands';
import type { Node as PmNode } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { editorSchema } from './schema.ts';
import { readDoc, sourcesOf, writeDocument } from './sourceDoc.ts';

const schema = editorSchema();
const backspace = chainCommands(deleteSelection, joinBackward, selectNodeBackward);

/** Every block kept as written is at the top of the document, never inside a list, quote or cell. */
function keptInside(doc: PmNode): number {
  let n = 0;
  doc.forEach((top) => {
    top.descendants((node) => {
      if (node.type.name === 'mdKept') n++;
    });
  });
  return n;
}

describe('a block kept as written', () => {
  it.each([
    ['after a list', '- a\n\n<div>x</div>\n'],
    ['after a quote', '> a\n\n<div>x</div>\n'],
    ['after a task', '- [ ] a\n\n<div>x</div>\n'],
  ])('is never pulled into the block before it by Backspace at its start: %s', (_, body) => {
    const r = readDoc(body, schema);
    if (!r) throw new Error('not read');
    const at = r.doc.child(0).nodeSize + 1;
    let state = EditorState.create({ doc: r.doc, selection: TextSelection.create(r.doc, at) });
    backspace(state, (tr) => {
      state = state.apply(tr);
    });
    expect(keptInside(state.doc)).toBe(0);
    expect(() => writeDocument(state.doc, sourcesOf(r.doc, r))).not.toThrow();
  });

  it('can’t be put inside a list, quote or cell by the schema', () => {
    const kept = schema.node('mdKept', null, [schema.text('<div>x</div>')]);
    const para = schema.node('paragraph', null, [schema.text('a')]);
    expect(() => schema.node('listItem', null, [para, kept]).check()).toThrow();
    expect(() => schema.node('blockquote', null, [kept]).check()).toThrow();
    expect(() => schema.node('doc', null, [kept]).check()).not.toThrow();
  });

  it('never takes a paragraph from a list into it by Delete at its end', () => {
    const r = readDoc('<div>x</div>\n\n- a\n', schema);
    if (!r) throw new Error('not read');
    let state = EditorState.create({ doc: r.doc, selection: TextSelection.create(r.doc, r.doc.child(0).nodeSize - 1) });
    chainCommands(deleteSelection, joinForward)(state, (tr) => {
      state = state.apply(tr);
    });
    expect(keptInside(state.doc)).toBe(0);
  });
});
