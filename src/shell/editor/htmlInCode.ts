// Raw HTML in a line of text (`mdHtml`) that comes into a code block or a block kept as written: the line is made code,
// or joined to one. Those hold only text, so ProseMirror drops every other piece: its characters are put back there.

import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep, type Step } from '@tiptap/pm/transform';

/** A piece of HTML taken out: its characters, where it was before its step, and where that is now. */
interface Dropped {
  html: string;
  from: number;
  pos: number;
}

/** The HTML a step takes out by itself, as fitting a line to a block of text does; null for any other step. */
function takenOut(step: Step, before: PmNode): { html: string; from: number } | null {
  if (!(step instanceof ReplaceStep) || step.slice.size || step.to - step.from !== 1) return null;
  const node = before.nodeAt(step.from);
  return node?.type.name === 'mdHtml' ? { html: String(node.attrs.html), from: step.from } : null;
}

/** What the transactions dropped at places that now are in code, the last first. */
function droppedIn(trs: readonly Transaction[], now: PmNode): Dropped[] {
  const out: Dropped[] = [];
  trs.forEach((tr, t) => {
    tr.steps.forEach((step, i) => {
      const taken = takenOut(step, tr.docs[i] as PmNode);
      if (!taken) return;
      let pos = tr.mapping.slice(i).map(taken.from, -1);
      for (const later of trs.slice(t + 1)) pos = later.mapping.map(pos, -1);
      // No code holds a piece of HTML, so one taken out of what's now code went as it became that.
      if (now.resolve(pos).parent.type.spec.code) out.push({ ...taken, pos });
    });
  });
  return out.sort((a, b) => b.pos - a.pos || b.from - a.from);
}

/** A transaction that puts back, as text, the HTML dropped as a line became code; null if none was. */
export function htmlAsCode(trs: readonly Transaction[], state: EditorState): Transaction | null {
  if (!trs.some((tr) => tr.docChanged)) return null;
  const dropped = droppedIn(trs, state.doc);
  if (!dropped.length) return null;
  const tr = state.tr;
  for (const { pos, html } of dropped) tr.insert(pos, state.schema.text(html));
  return tr;
}

export const HtmlInCode = Extension.create({
  name: 'htmlInCode',
  addProseMirrorPlugins: () => [new Plugin({ appendTransaction: (trs, _old, state) => htmlAsCode(trs, state) })],
});
