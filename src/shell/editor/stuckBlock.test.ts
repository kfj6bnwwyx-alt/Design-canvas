import { EditorState } from '@tiptap/pm/state';
import type { DecorationSet } from '@tiptap/pm/view';
import { describe, expect, it } from 'vitest';
import { editorSchema } from './schema.ts';
import { readDoc } from './sourceDoc.ts';
import { markStuck, stuckKey, stuckPlugin } from './stuckBlock.ts';

const schema = editorSchema();

function state() {
  const doc = readDoc('One.\n\nTwo.\n\nThree.\n', schema)?.doc;
  return EditorState.create({ doc, schema, plugins: [stuckPlugin()] });
}

const outlined = (s: EditorState) => {
  const plugin = stuckKey.get(s);
  const set = plugin ? (plugin.props.decorations?.call(plugin, s) as DecorationSet | null | undefined) : null;
  return set ? set.find().map((d) => s.doc.nodeAt(d.from)?.textContent) : [];
};

describe('the block whose change was not saved', () => {
  it('is outlined, and only that one', () => {
    const tr = markStuck(state(), 1);
    const next = state().apply(tr ?? state().tr);
    expect(outlined(next)).toEqual(['Two.']);
    expect(next.doc.eq(state().doc)).toBe(true);
  });

  it('stops being outlined once a change is saved', () => {
    let s = state();
    s = s.apply(markStuck(s, 2) ?? s.tr);
    s = s.apply(markStuck(s, null) ?? s.tr);
    expect(outlined(s)).toEqual([]);
    expect(markStuck(s, null)).toBeNull();
  });
});
