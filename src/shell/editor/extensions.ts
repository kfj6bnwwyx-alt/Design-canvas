// What the rich editor's documents are made of: Tiptap's nodes and marks for what Markdown (GFM) has, and four of the
// canvas's own. A link keeps only an address `safeHref` allows; an image never loads by being shown (`imageView.ts`);
// raw HTML, a footnote's marker, a reference or a titled link in a line of text is a piece of its own, shown as its
// characters (`mdPiece`); and a block the editor can't represent stays exactly as it was written (`mdKept`). The schema is all a pasted page
// can become: anything else in it is dropped.

import { type AnyExtension, Extension, Mark, Node } from '@tiptap/core';
import { Blockquote } from '@tiptap/extension-blockquote';
import { Bold } from '@tiptap/extension-bold';
import { Code } from '@tiptap/extension-code';
import { CodeBlock } from '@tiptap/extension-code-block';
import { Document } from '@tiptap/extension-document';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Heading } from '@tiptap/extension-heading';
import { HorizontalRule } from '@tiptap/extension-horizontal-rule';
import { Italic } from '@tiptap/extension-italic';
import { BulletList, ListItem, ListKeymap, OrderedList, TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Strike } from '@tiptap/extension-strike';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Text } from '@tiptap/extension-text';
import { Dropcursor, Gapcursor, Placeholder, TrailingNode, UndoRedo } from '@tiptap/extensions';
import { type PieceKind, safeHref } from '../../shared/markdown.ts';
import { AutoLink } from './autoLink.ts';
import { enterInCell, shiftEnterInCell } from './cellKeys.ts';
import { CleanText } from './cleanText.ts';
import { imageView } from './imageView.ts';
import { PieceInCode } from './pieceInCode.ts';
import { pieceText } from './pieces.ts';
import { StuckBlock } from './stuckBlock.ts';

export type Align = 'left' | 'right' | 'center' | null;

export const alignOf = (v: string | null | undefined): Align =>
  v === 'left' || v === 'right' || v === 'center' ? v : null;

/** A link: an absolute http(s) address only, opened in a new tab and never followed by a click while writing. */
const Link = Mark.create({
  name: 'link',
  priority: 1000,
  inclusive: false,
  addAttributes() {
    return { href: { default: null } };
  },
  parseHTML() {
    return [
      {
        tag: 'a[href]',
        getAttrs: (el) => {
          const href = safeHref(el.getAttribute('href') ?? '');
          return href ? { href } : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    const href = safeHref(String(HTMLAttributes.href ?? ''));
    return ['a', { href, target: '_blank', rel: 'noopener noreferrer nofollow' }, 0];
  },
});

/**
 * An image. Its HTML is a span, never an `<img>`: anything drawn from the schema into this page would load it. In the
 * editor it's a node view with the same *Show image* button a document has when read.
 */
const MdImage = Node.create({
  name: 'mdImage',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes() {
    return { src: { default: '' }, alt: { default: '' } };
  },
  parseHTML() {
    const read = (src: string | null, alt: string | null) => {
      const safe = safeHref(src ?? '');
      return safe ? { src: safe, alt: alt ?? '' } : false;
    };
    return [
      { tag: 'img[src]', getAttrs: (el) => read(el.getAttribute('src'), el.getAttribute('alt')) },
      { tag: 'span[data-md-image]', getAttrs: (el) => read(el.getAttribute('data-md-image'), el.textContent) },
    ];
  },
  renderHTML({ node }) {
    return ['span', { 'data-md-image': String(node.attrs.src) }, String(node.attrs.alt ?? '')];
  },
  renderText: ({ node }) => String(node.attrs.alt ?? ''),
  addNodeView() {
    return imageView;
  },
});

/** What a piece says it is, pointed at. */
const PIECE_TITLES: Record<PieceKind, string> = {
  html: 'HTML, kept as written',
  note: 'A footnote, kept as written',
  ref: 'A reference, kept as written',
  short: 'A reference, kept as written',
  titled: 'A link or image with a title, kept as written',
};

/**
 * A piece of a line exactly as written (`pieces.ts`): raw HTML (`<kbd>`, `<br>`, a comment), a footnote's marker, a
 * reference, a link or image with a title. It's shown as its characters, moved or deleted whole and never typed into,
 * so the text around it stays formatted. Like a block kept as written, it has no rule to be made from pasted HTML:
 * copied and pasted, it's text.
 */
const MdPiece = Node.create({
  name: 'mdPiece',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      md: { default: '', rendered: false },
      kind: { default: 'html', rendered: false },
      def: { default: '', rendered: false },
    };
  },
  renderHTML({ node }) {
    const kind = node.attrs.kind as PieceKind;
    return ['span', { class: `md-piece md-piece-${kind}`, title: PIECE_TITLES[kind] }, pieceText(node)];
  },
  renderText: ({ node }) => pieceText(node),
});

/**
 * Markdown the editor can't show formatted (a block of raw HTML, a footnote's or a link's definition, a list mixing tasks and items…),
 * kept exactly as written and edited as text. It has no rule to be made from pasted HTML, so a paste can never write
 * raw markup into the file through it.
 */
const MdKept = Node.create({
  name: 'mdKept',
  // Its own group, which only the document holds: Markdown kept as written is a whole top-level block, and can't be
  // written inside a list, quote or cell (a Backspace or a join would otherwise pull it into one).
  group: 'kept',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  renderHTML() {
    return ['div', { class: 'md-kept', 'data-label': 'Kept as written' }, ['pre', 0]];
  },
});

const alignAttribute = {
  align: {
    default: null,
    parseHTML: (el: HTMLElement) => alignOf(el.style.textAlign || el.getAttribute('align')),
    renderHTML: (attrs: Record<string, unknown>) => (attrs.align ? { style: `text-align: ${attrs.align}` } : {}),
  },
};

const AlignedCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...alignAttribute };
  },
});

const AlignedHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...alignAttribute };
  },
});

/** Code text can be bold, or a link, as it can in Markdown. */
const CodeMark = Code.extend({ excludes: '' });

export interface EditorHooks {
  /** ⌘K: ask for a link's address. */
  onLink: () => void;
}

const Shortcuts = Extension.create<EditorHooks>({
  name: 'canvasShortcuts',
  addOptions() {
    return { onLink: () => {} };
  },
  addKeyboardShortcuts() {
    return {
      'Mod-k': () => {
        this.options.onLink();
        return true;
      },
    };
  },
});

/** Enter and Shift+Enter in a table cell (`cellKeys.ts`), before the keys lists, paragraphs and line breaks bind. */
const CellKeys = Extension.create({
  name: 'canvasCellKeys',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => enterInCell(editor.state, editor.view.dispatch),
      'Shift-Enter': ({ editor }) => shiftEnterInCell(editor.state),
    };
  },
});

const PLACEHOLDER = 'Write here: # a heading, - a list, [ ] a checkbox, **bold**';

/** The largest number a Markdown list can start at: nine digits. */
const MAX_START = 999_999_999;

/** A start read from pasted HTML, as a Markdown list can have it. */
const listStart = (raw: string | null): number => {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), MAX_START) : 1;
};

/** A numbered list whose start, pasted, is one Markdown can write. */
const NumberedList = OrderedList.extend({
  addAttributes() {
    const parent = this.parent?.() ?? {};
    return {
      ...parent,
      start: { ...parent.start, default: 1, parseHTML: (el: HTMLElement) => listStart(el.getAttribute('start')) },
    };
  },
});

/** The document: blocks, and blocks kept as written, which nothing else holds. */
const CanvasDocument = Document.extend({ content: '(block | kept)+' });

/** The nodes and marks alone: all the conversions need. */
export function schemaExtensions(): AnyExtension[] {
  return [
    CanvasDocument,
    Paragraph,
    Text,
    Heading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
    Bold,
    Italic,
    Strike,
    CodeMark,
    Link,
    HardBreak,
    Blockquote,
    CodeBlock,
    HorizontalRule,
    BulletList,
    NumberedList,
    ListItem,
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    AlignedHeader,
    AlignedCell,
    MdImage,
    MdPiece,
    MdKept,
  ];
}

/** Everything the editor runs with. */
export function editorExtensions(hooks: EditorHooks): AnyExtension[] {
  return [
    ...schemaExtensions(),
    ListKeymap,
    UndoRedo,
    Dropcursor,
    Gapcursor,
    TrailingNode,
    Placeholder.configure({ placeholder: PLACEHOLDER }),
    Shortcuts.configure(hooks),
    CellKeys,
    StuckBlock,
    CleanText,
    PieceInCode,
    AutoLink,
  ];
}
