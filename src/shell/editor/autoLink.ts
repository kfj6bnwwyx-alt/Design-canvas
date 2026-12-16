// A web address typed or pasted becomes a link as it's typed, so the editor shows what the file says: the writer makes a
// link of every address in text (`linkedAddresses`, `escape.ts`), and a person typing one sees it as one. It's linked
// when it's finished: after a space is typed after it, after Enter, and at the end of a paste. Never in code, and never
// one that's a link already.
//
// The link is its own step for undo: undo straight after takes off the link and leaves the address as text. Text stays
// text for the session (the address is remembered, and moves with the text it's on) so typing on doesn't make a link
// of it again. Markdown can't hold that: every way of writing an address in text reads back as a link, the canvas's
// own reader included, so what's written for it is still the link (`escape.ts`).

import { Extension } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { MarkType, Node as PmNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { safeHref } from '../../shared/markdown.ts';
import { linkedAddresses } from './escape.ts';

interface Span {
  from: number;
  to: number;
}

/** What the plugin remembers: the links it made, which are watched, and the addresses someone took the link off. */
interface Memory {
  made: Span[];
  declined: Span[];
}

const key = new PluginKey<Memory>('autoLink');

/** A place where an address may just have been finished: at a position, or over a range that was put in. */
type Trigger = { kind: 'after'; at: number } | { kind: 'within'; from: number; to: number };

/** Whether a step puts in nothing but one space or tab: a key typed after the address. */
function isTypedSpace(step: ReplaceStep): boolean {
  const { content } = step.slice;
  return (
    content.childCount === 1 && content.firstChild?.isText === true && /^[ \t]$/.test(content.firstChild.text ?? '')
  );
}

/** Whether a step splits a block where it is: Enter, in a paragraph, an item or a quote. */
function isSplit(step: ReplaceStep): boolean {
  const { slice } = step;
  return (
    step.from === step.to &&
    slice.openStart > 0 &&
    slice.openEnd > 0 &&
    !slice.content.textBetween(0, slice.content.size)
  );
}

/** What the transactions did that may have finished an address, in the document they leave. */
function triggersOf(trs: readonly Transaction[]): Trigger[] {
  const found: Trigger[] = [];
  trs.forEach((tr, t) => {
    // What undo and redo do, and a document put in from elsewhere, isn't typing.
    if (!tr.docChanged || tr.getMeta('history$') || tr.getMeta('addToHistory') === false) return;
    const pasted = tr.getMeta('uiEvent') === 'paste' || tr.getMeta('uiEvent') === 'drop';
    tr.steps.forEach((step, s) => {
      if (!(step instanceof ReplaceStep)) return;
      const after = (pos: number, assoc: number) => {
        let at = tr.mapping.slice(s + 1).map(pos, assoc);
        for (const later of trs.slice(t + 1)) at = later.mapping.map(at, assoc);
        return at;
      };
      if (pasted)
        found.push({ kind: 'within', from: after(step.from, -1), to: after(step.from + step.slice.size, -1) });
      else if (isTypedSpace(step)) found.push({ kind: 'after', at: after(step.from, -1) });
      else if (isSplit(step)) found.push({ kind: 'after', at: after(step.from, -1) });
    });
  });
  return found;
}

/** A textblock's text, one character for each of its nodes, so an offset in it is an offset in the block. */
const textOf = (block: PmNode): string => block.textBetween(0, block.content.size, '\n', ' ');

const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

/** The marks that mean text isn't linked: code, or a link already. */
function hasMarkIn(doc: PmNode, span: Span, types: MarkType[]): boolean {
  return types.some((type) => doc.rangeHasMark(span.from, span.to, type));
}

/** The textblock a position is in, if links can be made in it: not code, and one that takes the link mark. */
function linkable(state: EditorState, at: number): { start: number; text: string } | null {
  const { doc } = state;
  const $at = doc.resolve(Math.min(Math.max(at, 0), doc.content.size));
  const block = $at.parent;
  const { link } = state.schema.marks;
  if (!link || !block.isTextblock || block.type.spec.code || !block.type.allowsMarkType(link)) return null;
  return { start: $at.start(), text: textOf(block) };
}

/** Whether the trigger has just finished an address that starts at `from` and whose text runs to `reach`. */
function finishes(trigger: Trigger, from: number, reach: number): boolean {
  // After a space or Enter: the address that runs up to there. After a paste: any the paste touches.
  if (trigger.kind === 'after') return reach === trigger.at;
  return reach === trigger.to || overlaps({ from, to: reach }, trigger);
}

/** Whether something keeps an address from being linked: code or a link on it, or someone who left it as text. */
function kept(state: EditorState, span: Span, memory: Memory): boolean {
  const { link, code } = state.schema.marks;
  const types = [link, code].filter((t): t is MarkType => !!t);
  return hasMarkIn(state.doc, span, types) || memory.declined.some((d) => overlaps(d, span));
}

/** The addresses to link in the block a position is in: those the trigger has just finished. */
function addressesAt(state: EditorState, trigger: Trigger, memory: Memory): (Span & { href: string })[] {
  const block = linkable(state, trigger.kind === 'after' ? trigger.at : trigger.to);
  if (!block) return [];
  const out: (Span & { href: string })[] = [];
  for (const found of linkedAddresses(block.text)) {
    const span = { from: block.start + found.index, to: block.start + found.index + found.address.length };
    const reach = block.start + found.index + found.reach;
    const href = safeHref(/^www\./i.test(found.address) ? `http://${found.address}` : found.address);
    if (href && finishes(trigger, span.from, reach) && !kept(state, span, memory)) out.push({ ...span, href });
  }
  return out;
}

const mapped = (spans: Span[], tr: Transaction): Span[] =>
  spans.flatMap((s) => {
    const from = tr.mapping.map(s.from, 1);
    const to = tr.mapping.map(s.to, -1);
    return from < to ? [{ from, to }] : [];
  });

/** The memory after a transaction: the links made are followed, and one that lost its link is an address to leave as text. */
function remember(tr: Transaction, memory: Memory, state: EditorState): Memory {
  const link = state.schema.marks.link;
  const added = (tr.getMeta(key) as Span[] | undefined) ?? [];
  const made = [...(tr.docChanged ? mapped(memory.made, tr) : memory.made), ...added];
  let declined = tr.docChanged ? mapped(memory.declined, tr) : memory.declined;
  const kept: Span[] = [];
  for (const span of made) {
    if (!link || state.doc.rangeHasMark(span.from, span.to, link)) kept.push(span);
    else declined = [...declined, span];
  }
  return { made: kept, declined };
}

/** The transaction that links what the transactions have just finished typing, as a step of its own for undo. */
function linkTransaction(trs: readonly Transaction[], state: EditorState): Transaction | null {
  const memory = key.getState(state);
  const link = state.schema.marks.link;
  if (!memory || !link) return null;
  const spans = new Map<number, Span & { href: string }>();
  for (const trigger of triggersOf(trs)) for (const a of addressesAt(state, trigger, memory)) spans.set(a.from, a);
  if (!spans.size) return null;
  const tr = state.tr;
  for (const { from, to, href } of spans.values()) tr.addMark(from, to, link.create({ href }));
  tr.setMeta(
    key,
    [...spans.values()].map(({ from, to }) => ({ from, to })),
  );
  return closeHistory(tr);
}

/** The plugin: linking what's been typed, and remembering what was left as text. */
export function autoLinkPlugin(): Plugin<Memory> {
  return new Plugin<Memory>({
    key,
    state: {
      init: () => ({ made: [], declined: [] }),
      apply: (tr, memory, _old, state) => remember(tr, memory, state),
    },
    appendTransaction: (trs, _old, state) => linkTransaction(trs, state),
  });
}

/** Typed and pasted addresses become links (`autoLink.ts`). */
export const AutoLink = Extension.create({
  name: 'canvasAutoLink',
  addProseMirrorPlugins() {
    return [autoLinkPlugin()];
  },
});
