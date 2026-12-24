// How the pieces kept as written that point at something in the document are drawn in the editor: a footnote's marker as
// its number, a reference link or image as a link with its text, as the reader draws them (`parseDocument`). Only the
// drawing: a piece still holds, and is written as, its exact characters (`pieces.ts`). One whose definition is gone is
// drawn as its characters, which is what the file then reads as.

import type { Node as PmNode } from '@tiptap/pm/model';
import {
  definitionsIn,
  type MdBlock,
  type MdInline,
  parseDocument,
  parseMarkdownSpans,
  SEPARATOR,
} from '../../shared/markdown.ts';
import { isPiece, pieceText } from './pieces.ts';

/** What a piece is drawn as: a footnote's number, or a link's text. */
export type Drawn = { t: 'note'; n: number } | { t: 'link'; children: MdInline[] };

/** A piece that's drawn as something other than its characters, and where it is. */
export interface DrawnPiece {
  pos: number;
  drawn: Drawn;
}

/** The labels a document defines, normalised as the parser does: a footnote's with its `^`. */
type Labels = ReadonlySet<string>;

const POINTING = ['note', 'ref', 'short'];

const pointing = (node: PmNode) => isPiece(node) && POINTING.includes(String(node.attrs.kind));

/** The label a stand-in definition is of: `[^1]: x` or `[ref]: x` (`standInFor`), `[ref]: <…>` (`definitionsIn`). */
const labelOf = (def: string): string => def.slice(1, def.endsWith(']: x') ? -4 : def.lastIndexOf(']: <'));

const normalised = (label: string) => label.replace(/\s+/g, ' ').trim().toLowerCase().toUpperCase().toLowerCase();

const RESULTS = 2000;

/** `make`, remembering what it gave for each text. */
function remembered<T>(make: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    if (known.has(text)) return known.get(text) as T;
    const made = make(text);
    if (known.size >= RESULTS) known.clear();
    known.set(text, made);
    return made;
  };
}

/** The labels a block kept as written defines. */
const labelsIn = remembered((md: string): string[] =>
  (md.includes(']:') ? (parseMarkdownSpans(md) ?? []) : []).flatMap((s) => definitionsIn(s.node)).map(labelOf),
);

/** What a text reads as where these labels are defined, each reference to one a link the reader follows. */
const readWith = remembered((text: string): MdBlock[] => parseDocument(text).filter((b) => b.t !== 'notes'));

/** The text with a definition before it of each label it mentions that the document defines. */
function withLabels(md: string, labels: Labels): string {
  const mentioned = new Set([...md.matchAll(/\[((?:\\.|[^[\]\\])+)\]/g)].map((m) => normalised(m[1] ?? '')));
  const defs = [...mentioned].filter((l) => labels.has(l)).map((l) => `[${l}]: ${l.startsWith('^') ? 'x' : ANY}\n\n`);
  return defs.length ? `${defs.join('')}${SEPARATOR}\n\n${md}` : md;
}

/** Any address the reader follows: a reference is drawn as a link wherever its definition points. */
const ANY = 'https://e.com/';

/** The footnotes cited in what was read, in order: the tree is plain data, so every `note` in it is one. */
function citedIn(tree: unknown): string[] {
  if (Array.isArray(tree)) return tree.flatMap(citedIn);
  if (typeof tree !== 'object' || tree === null) return [];
  const node = tree as Record<string, unknown>;
  if (node.t === 'note') return [String(node.id)];
  return ['children', 'items', 'head', 'rows'].flatMap((k) => citedIn(node[k]));
}

/** Whether anything of these nodes would show. */
const shows = (nodes: MdInline[]): boolean =>
  nodes.some((n) => {
    if ('children' in n) return shows(n.children);
    return n.t === 'note' || (n.t === 'image' ? !!n.alt : 'text' in n && !!n.text.trim());
  });

/** A reference's text, or null when there's none to show, or it isn't a reference here (its definition is gone). */
function linkText(piece: PmNode, labels: Labels): MdInline[] | null {
  const [line] = readWith(withLabels(pieceText(piece), labels));
  const [only, ...more] = line?.t === 'paragraph' ? line.children : [];
  if (more.length || !only) return null;
  const children = only.t === 'link' ? only.children : [only];
  return only.t !== 'text' && shows(children) ? children : null;
}

/** The pieces in a top-level block that point at something, by where they are from its start: once for each block. */
const inBlock = new WeakMap<PmNode, { offset: number; node: PmNode }[]>();

function piecesIn(block: PmNode): { offset: number; node: PmNode }[] {
  const known = inBlock.get(block);
  if (known) return known;
  const found: { offset: number; node: PmNode }[] = [];
  block.descendants((node, pos) => {
    if (pointing(node)) found.push({ offset: pos + 1, node });
  });
  inBlock.set(block, found);
  return found;
}

const isKept = (block: PmNode) => block.type.name === 'mdKept';

function definedIn(doc: PmNode): Labels {
  const labels = new Set<string>();
  doc.forEach((block) => {
    if (isKept(block)) for (const label of labelsIn(block.textContent)) labels.add(label);
  });
  return labels;
}

/** Footnotes numbered as they're first cited, as the reader does. */
class Numbers {
  private readonly byId = new Map<string, number>();

  of(id: string): number {
    const n = this.byId.get(id) ?? this.byId.size + 1;
    this.byId.set(id, n);
    return n;
  }
}

/** The same nodes with their footnotes numbered as in this document, not as in the text they were read from. */
const renumbered = (nodes: MdInline[], numbers: Numbers): MdInline[] =>
  nodes.map((node) => {
    if (node.t === 'note') return { ...node, n: numbers.of(node.id) };
    return 'children' in node ? { ...node, children: renumbered(node.children, numbers) } : node;
  });

function drawnAs(piece: PmNode, labels: Labels, numbers: Numbers): Drawn | null {
  const label = labelOf(String(piece.attrs.def));
  if (!labels.has(label)) return null;
  if (piece.attrs.kind === 'note') return { t: 'note', n: numbers.of(label.slice(1)) };
  const children = linkText(piece, labels);
  return children ? { t: 'link', children: renumbered(children, numbers) } : null;
}

/** The pieces of the document drawn as what they point at, in order. */
export function drawnPieces(doc: PmNode): DrawnPiece[] {
  const labels = definedIn(doc);
  if (!labels.size) return [];
  const out: DrawnPiece[] = [];
  const numbers = new Numbers();
  doc.forEach((block, at) => {
    // A block shown as its Markdown is read by the reader like any other, so a footnote cited in it has its number.
    if (isKept(block)) {
      if (block.textContent.includes('[^'))
        for (const id of citedIn(readWith(withLabels(block.textContent, labels)))) numbers.of(id);
      return;
    }
    for (const { offset, node } of piecesIn(block)) {
      const drawn = drawnAs(node, labels, numbers);
      if (drawn) out.push({ pos: at + offset, drawn });
    }
  });
  return out;
}
