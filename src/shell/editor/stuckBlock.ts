// The block whose change couldn't be written (a fault: writing always succeeds), outlined so the person can see what
// "Last change not saved" is about. Set by a transaction's meta; drawn as a decoration, so the document isn't changed.

import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/** Which top-level block is stuck, by index, or null. */
export const stuckKey = new PluginKey<number | null>('stuckBlock');

/** The outline over top-level block `index`, or nothing. */
function outline(doc: PmNode, index: number | null): DecorationSet {
  if (index === null || index >= doc.childCount) return DecorationSet.empty;
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  const node = doc.child(index);
  return DecorationSet.create(doc, [Decoration.node(pos, pos + node.nodeSize, { class: 'doc-stuck-block' })]);
}

export const stuckPlugin = () =>
  new Plugin<number | null>({
    key: stuckKey,
    state: {
      init: () => null,
      apply: (tr, was) => {
        const set = tr.getMeta(stuckKey) as number | null | undefined;
        return set === undefined ? was : set;
      },
    },
    props: { decorations: (state) => outline(state.doc, stuckKey.getState(state) ?? null) },
  });

/** A transaction marking block `index` stuck, or none (null); not a step for undo. Null if nothing would change. */
export function markStuck(state: EditorState, index: number | null): Transaction | null {
  if ((stuckKey.getState(state) ?? null) === index) return null;
  return state.tr.setMeta(stuckKey, index).setMeta('addToHistory', false);
}

export const StuckBlock = Extension.create({
  name: 'canvasStuckBlock',
  addProseMirrorPlugins: () => [stuckPlugin()],
});
