// The canvas's own Markdown tree (`src/shared/markdown.ts`) as the rich editor's document. The tree
// already holds only what's safe to show (http(s) links and images, raw HTML as its characters), so the editor starts from the
// same reading of a document as the reader does.

import type { JSONContent } from '@tiptap/core';
import type { MdBlock, MdInline, MdItem } from '../../shared/markdown.ts';

/**
 * Strict: a block the editor can't hold as written is null, for the caller to keep as written. Lenient (pasting):
 * it's made into the nearest thing the editor has.
 */
type Mode = 'strict' | 'lenient';

interface JsonMark {
  type: string;
  attrs?: Record<string, unknown>;
}

const MARK_OF = { em: 'italic', strong: 'bold', del: 'strike' } as const;

/** Marks with one more, each type once: a link inside a link keeps the inner address. */
const withMark = (marks: JsonMark[], mark: JsonMark): JsonMark[] => [
  ...marks.filter((m) => m.type !== mark.type),
  mark,
];

const marked = (node: JSONContent, marks: JsonMark[]): JSONContent => (marks.length ? { ...node, marks } : node);

/** A piece of the line kept as written (`pieces.ts`). */
const pieceJson = ({ kind, md, def }: Omit<Extract<MdInline, { t: 'piece' }>, 't'>, marks: JsonMark[]): JSONContent =>
  marked({ type: 'mdPiece', attrs: { md, kind, def } }, marks);

function inlineNode(node: MdInline, marks: JsonMark[], mode: Mode): JSONContent[] {
  switch (node.t) {
    case 'text':
      // Raw HTML is held as itself only when read from the file: pasted, it's text, so a paste can't write markup.
      if (node.html && mode === 'strict') return [pieceJson({ kind: 'html', md: node.text, def: '' }, marks)];
      return node.text ? [marked({ type: 'text', text: node.text }, marks)] : [];
    case 'code':
      return node.text ? [marked({ type: 'text', text: node.text }, withMark(marks, { type: 'code' }))] : [];
    case 'em':
    case 'strong':
    case 'del':
      return inlineJson(node.children, withMark(marks, { type: MARK_OF[node.t] }), mode);
    case 'link':
      return inlineJson(node.children, withMark(marks, { type: 'link', attrs: { href: node.href } }), mode);
    case 'image':
      return [marked({ type: 'mdImage', attrs: { src: node.src, alt: node.alt } }, marks)];
    case 'br':
      return [{ type: 'hardBreak' }];
    case 'piece':
      return mode === 'strict' ? [pieceJson(node, marks)] : [marked({ type: 'text', text: node.md }, marks)];
    // Only a document being shown has one: the editor reads a footnote's marker as a piece.
    case 'note':
      return [];
  }
}

/** Inline content, with the marks it's inside. */
function inlineJson(nodes: MdInline[], marks: JsonMark[], mode: Mode): JSONContent[] {
  return nodes.flatMap((n) => inlineNode(n, marks, mode));
}

const paragraph = (inline: MdInline[], mode: Mode): JSONContent => {
  const content = inlineJson(inline, [], mode);
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
};

function blocksJson(blocks: MdBlock[], mode: Mode): JSONContent[] | null {
  const out: JSONContent[] = [];
  for (const b of blocks) {
    const json = blockJson(b, mode);
    if (json) out.push(json);
    else if (mode === 'strict') return null;
  }
  return out;
}

/** An item's blocks: the editor's list items start with a paragraph, so one that doesn't gets an empty one. */
function itemContent(item: MdItem, mode: Mode): JSONContent[] | null {
  const content = blocksJson(item.children, mode);
  if (!content) return null;
  return content[0]?.type === 'paragraph' ? content : [{ type: 'paragraph' }, ...content];
}

function listKind(list: Extract<MdBlock, { t: 'list' }>, mode: Mode): 'task' | 'plain' | null {
  const tasks = list.items.filter((i) => i.checked !== null).length;
  if (tasks === 0) return 'plain';
  if (tasks === list.items.length && !list.ordered) return 'task';
  if (mode === 'strict') return null;
  return list.ordered ? 'plain' : 'task';
}

function listJson(list: Extract<MdBlock, { t: 'list' }>, mode: Mode): JSONContent | null {
  const kind = listKind(list, mode);
  if (!kind) return null;
  const items: JSONContent[] = [];
  for (const item of list.items) {
    const content = itemContent(item, mode);
    if (!content) return null;
    items.push(
      kind === 'task'
        ? { type: 'taskItem', attrs: { checked: !!item.checked }, content }
        : { type: 'listItem', content },
    );
  }
  if (kind === 'task') return { type: 'taskList', content: items };
  return list.ordered
    ? { type: 'orderedList', attrs: { start: list.start }, content: items }
    : { type: 'bulletList', content: items };
}

/** A table, every row as wide as its head, as GitHub draws a short row. */
function tableJson(table: Extract<MdBlock, { t: 'table' }>, mode: Mode): JSONContent {
  const width = table.head.length;
  const row = (cells: MdInline[][], type: 'tableHeader' | 'tableCell'): JSONContent => ({
    type: 'tableRow',
    content: Array.from({ length: width }, (_, i) => ({
      type,
      attrs: { align: table.align[i] ?? null },
      content: [paragraph(cells[i] ?? [], mode)],
    })),
  });
  return {
    type: 'table',
    content: [row(table.head, 'tableHeader'), ...table.rows.map((r) => row(r, 'tableCell'))],
  };
}

function blockJson(b: MdBlock, mode: Mode): JSONContent | null {
  switch (b.t) {
    case 'heading': {
      const content = inlineJson(b.children, [], mode);
      return { type: 'heading', attrs: { level: b.depth }, ...(content.length ? { content } : {}) };
    }
    case 'paragraph':
      return paragraph(b.children, mode);
    case 'code':
      return {
        type: 'codeBlock',
        attrs: { language: b.lang || null },
        ...(b.text ? { content: [{ type: 'text', text: b.text }] } : {}),
      };
    case 'quote': {
      const content = blocksJson(b.children, mode);
      return content && { type: 'blockquote', content: content.length ? content : [{ type: 'paragraph' }] };
    }
    case 'list':
      return listJson(b, mode);
    case 'table':
      return b.head.length ? tableJson(b, mode) : null;
    case 'hr':
      return { type: 'horizontalRule' };
    case 'notes':
      return null;
  }
}

/** Blocks for pasting: everything becomes something. */
export const pastedJson = (blocks: MdBlock[]): JSONContent[] => blocksJson(blocks, 'lenient') ?? [];

/** One block for the editor as it reads, or null if it can't be held as written. */
export const strictJson = (b: MdBlock): JSONContent | null => blockJson(b, 'strict');

/** A block kept exactly as written. */
export const keptJson = (text: string): JSONContent =>
  text ? { type: 'mdKept', content: [{ type: 'text', text }] } : { type: 'mdKept' };
