// What's pasted into a document. Markdown text becomes formatted, read by the same parser the reader uses. HTML is
// cleaned of everything that runs or loads before ProseMirror reads it (in a document of its own, which loads nothing)
// against the schema, which keeps only what it knows: no raw HTML can reach the file.

import { Fragment, type Node as PmNode, type Schema, Slice } from '@tiptap/pm/model';
import { parseMarkdown } from '../../shared/markdown.ts';
import { pastedJson } from './fromMd.ts';
import { inlineMarkdown } from './inline.ts';
import { blocksMarkdown } from './toMd.ts';

/** Elements dropped from pasted HTML with all they hold. */
const DROPPED =
  'script,style,link,meta,base,iframe,frame,frameset,object,embed,applet,template,noscript,form,svg,math,audio,video,source,track,canvas,portal';

/** Attributes the schema reads; every other one, `on…` handlers included, is dropped. */
const KEPT = new Set([
  'href',
  'src',
  'alt',
  'start',
  'align',
  'style',
  'data-checked',
  'data-type',
  'data-md-image',
  'data-pm-slice',
]);

/** The most columns or rows one pasted cell is taken to cover. */
const MAX_SPAN = 50;

const spanOf = (cell: Element, name: string) => {
  const n = Number.parseInt(cell.getAttribute(name) ?? '', 10);
  return Number.isFinite(n) && n > 1 ? Math.min(n, MAX_SPAN) : 1;
};

const isCell = (el: Element) => el.tagName === 'TD' || el.tagName === 'TH';

/** Rows covered below by cells above, by column, counted down as each row is filled. */
type Below = Map<number, number>;

function takeBelow(below: Below, col: number): boolean {
  const left = below.get(col) ?? 0;
  if (left > 0) below.set(col, left - 1);
  return left > 0;
}

/** A row with an empty cell where one above reaches down, and as many cells as a cell spanning columns covers. */
function evenRow(row: Element, below: Below) {
  const doc = row.ownerDocument;
  let col = 0;
  for (const cell of [...row.children].filter(isCell)) {
    while (takeBelow(below, col++)) row.insertBefore(doc.createElement('td'), cell);
    col--;
    const across = spanOf(cell, 'colspan');
    const down = spanOf(cell, 'rowspan');
    cell.removeAttribute('colspan');
    cell.removeAttribute('rowspan');
    for (let k = 0; k < across; k++) {
      if (k > 0) cell.after(doc.createElement(cell.tagName.toLowerCase()));
      if (down > 1) below.set(col + k, down - 1);
    }
    col += across;
  }
  const last = Math.max(-1, ...[...below.keys()].filter((c) => (below.get(c) ?? 0) > 0));
  for (; col <= last; col++) if (takeBelow(below, col)) row.append(doc.createElement('td'));
}

/**
 * A table whose cells span columns or rows as one with a cell for each: Markdown tables have no spans, and a cell
 * spanning two would be written as one, its neighbours shifted and the last one lost.
 */
function evenCells(table: Element) {
  const below: Below = new Map();
  for (const row of rowsOf(table)) evenRow(row, below);
}

const rowsOf = (table: Element) => [...table.querySelectorAll('tr')].filter((row) => row.closest('table') === table);

/** A cell as a head cell or a body cell, with its content, aligned as the head of its column is. */
function asCell(cell: Element, tag: 'th' | 'td', align: string): Element {
  const made = cell.ownerDocument.createElement(tag);
  made.append(...cell.childNodes);
  if (align) made.setAttribute('align', align);
  cell.replaceWith(made);
  return made;
}

const alignOfCell = (cell: Element) =>
  ((cell as HTMLElement).style?.textAlign || cell.getAttribute('align') || '').toLowerCase();

/**
 * A table as Markdown has one: its first row the head, the rest the body, each column aligned one way (the head's).
 * What's pasted is shown as it will be saved.
 */
function asMarkdownTable(table: Element) {
  const [head, ...body] = rowsOf(table);
  if (!head) return;
  const aligns = [...head.children].filter(isCell).map((cell) => {
    const align = alignOfCell(cell);
    asCell(cell, 'th', align);
    return align;
  });
  for (const row of body) {
    for (const [i, cell] of [...row.children].filter(isCell).entries()) asCell(cell, 'td', aligns[i] ?? '');
  }
}

/** Pasted HTML with nothing in it that could run or load anything. The parse makes an inert document. */
export function cleanPastedHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const el of doc.querySelectorAll(DROPPED)) el.remove();
  for (const table of doc.querySelectorAll('table')) {
    evenCells(table);
    asMarkdownTable(table);
  }
  for (const el of doc.body.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) if (!KEPT.has(attr.name.toLowerCase())) el.removeAttribute(attr.name);
  }
  return doc.body.innerHTML;
}

const MARKDOWN_BLOCK = /^ {0,3}(#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>|```|~~~|\|.*\|\s*$)/m;
const MARKDOWN_INLINE = /\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\)/;
/** HTML that says what's formatted: a page's or a word processor's, not a code editor's coloured lines. */
const FORMATTED_HTML = /<(p|h[1-6]|ul|ol|li|strong|b|em|i|a|table|blockquote|img)[\s>]/i;

/** Whether the pasted text is better read as Markdown than taken as the HTML beside it, or as plain lines. */
export function pastesAsMarkdown(text: string, html: string): boolean {
  if (!text.trim() || !(MARKDOWN_BLOCK.test(text) || MARKDOWN_INLINE.test(text))) return false;
  return !html || !FORMATTED_HTML.test(html);
}

/** Markdown as a slice to paste, open at both ends so a single line joins the paragraph it's pasted into. */
export function markdownSlice(text: string, schema: Schema): Slice | null {
  const nodes: PmNode[] = [];
  for (const json of pastedJson(parseMarkdown(text))) {
    try {
      const node = schema.nodeFromJSON(json);
      node.check();
      nodes.push(node);
    } catch {
      // A block the schema can't hold is left out of the paste.
    }
  }
  return nodes.length ? Slice.maxOpen(Fragment.from(nodes)) : null;
}

/** What's copied, as Markdown, for the plain-text side of the clipboard. */
export function sliceMarkdown(slice: Slice, schema: Schema): string {
  const first = slice.content.firstChild;
  if (!first) return '';
  try {
    if (first.isInline) return inlineMarkdown(schema.node('paragraph', null, slice.content));
    return blocksMarkdown(schema.node('doc', null, slice.content));
  } catch {
    return slice.content.textBetween(0, slice.content.size, '\n\n');
  }
}
