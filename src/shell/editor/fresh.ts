// A changed block's Markdown, written so that it reads back as the same block. The usual way of writing it is tried
// first, then other delimiters, each piece in its own, then the letter that keeps emphasis from opening or closing as
// its HTML character reference (**`npm`**&#115;), and punctuation left out of emphasis (the editor takes the emphasis
// off that punctuation too). Some formatting GFM can't hold at all: code with `\|` in a table cell. Then
// that formatting is taken off, the fewest marks first, until the block reads back; the editor takes it off too and
// says so. Text with no formatting always reads back, so every block can be written.

import { Fragment, type MarkType, type Node as PmNode, type Schema } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { parseForEditor } from '../../shared/markdown.ts';
import { applyFixes, type Fix, type Removal, type Replace } from './fixes.ts';
import { strictJson } from './fromMd.ts';
import { opensBlock, STYLE, type Style } from './inline.ts';
import { marksLeftOff } from './leftOff.ts';
import { isBlank, meaning } from './meaning.ts';
import { fitPieces, textFix } from './pieceFit.ts';
import { asText, holds, isHtmlBlock, isPiece, pieceText, standIns } from './pieces.ts';
import { type Around, blockMarkdown, listMarker } from './toMd.ts';

/**
 * The block this Markdown reads as, alone, or null if it reads as anything else. `defs`: the definitions its references
 * need (`standIns`).
 */
export function readBlock(md: string, schema: Schema, defs = ''): PmNode | null {
  const back = parseForEditor(`${defs}${md}`);
  const json = back.length === 1 && back[0] ? strictJson(back[0]) : null;
  if (!json) return null;
  try {
    return schema.nodeFromJSON(json);
  } catch {
    return null;
  }
}

const DELIMITERS: Style[] = [STYLE, { em: '_', strong: '**' }, { em: '*', strong: '__' }, { em: '_', strong: '__' }];
/** Put for a style that codes letters: each try counts its own (`firstThatReadsBack`). */
const UNCOUNTED = () => {};
/** The ways of writing emphasis tried, in order: the usual one first, letters coded next, punctuation left out of it last. */
const STYLES: Style[] = [
  ...DELIMITERS,
  ...DELIMITERS.map((d) => ({ ...d, split: true })),
  ...DELIMITERS.map((d) => ({ ...d, split: true, links: true })),
  ...DELIMITERS.map((d) => ({ ...d, short: true })),
  ...DELIMITERS.map((d) => ({ ...d, coded: UNCOUNTED })),
  ...DELIMITERS.map((d) => ({ ...d, split: true, coded: UNCOUNTED })),
  ...DELIMITERS.map((d) => ({ ...d, short: true, coded: UNCOUNTED })),
  ...DELIMITERS.map((d) => ({ ...d, loose: true })),
  ...DELIMITERS.map((d) => ({ ...d, split: true, loose: true })),
  ...DELIMITERS.map((d) => ({ ...d, split: true, links: true, loose: true })),
];

const EMPHASIS = ['bold', 'italic', 'strike'];

const hasEmphasis = (node: PmNode) => holds(node, (child) => child.marks.some((m) => EMPHASIS.includes(m.type.name)));

/** The ways of writing to try for a block: with a piece that could open a block, each again with that kept from it. */
function stylesFor(node: PmNode): Style[] {
  const styles = hasEmphasis(node) ? STYLES : [STYLE];
  const opens = holds(node, (child) => isPiece(child) && opensBlock(child));
  return opens ? [...styles, ...styles.map((s) => ({ ...s, guarded: true }))] : styles;
}

/** A way of writing a block that reads back: the Markdown, and the formatting it leaves off punctuation. */
interface Writing {
  md: string;
  left: Removal[];
  /** How many letters are written as HTML character references, so the formatting beside them holds. */
  coded?: number;
}

/** A block with some formatting taken off, in a document of its own (the block at 0). */
function without(node: PmNode, removals: Removal[]): PmNode {
  const tr = new Transform(node.type.schema.node('doc', null, [node]));
  for (const r of removals) tr.removeMark(r.from, r.to, node.type.schema.marks[r.mark]);
  return tr.doc.firstChild as PmNode;
}

/**
 * How the Markdown reads back as `node`: with nothing left off, with emphasis left off punctuation (only for the
 * ways of writing that leave it off, and then the block without it must be exactly what's read), or not at all.
 */
function readsAs(md: string, node: PmNode, loose: boolean): Writing | null {
  const back = readBlock(md, node.type.schema, standIns(node));
  if (!back) return null;
  if (meaning(back) === meaning(node)) return { md, left: [] };
  if (!loose || meaning(back, true) !== meaning(node, true)) return null;
  const left = marksLeftOff(node, back);
  return left?.length && meaning(without(node, left)) === meaning(back) ? { md, left } : null;
}

/** The first way of writing the block that reads back as it, or null. */
function firstThatReadsBack(node: PmNode, around: Around): Writing | null {
  const tried = new Set<string>();
  for (const style of stylesFor(node)) {
    let coded = 0;
    const md = blockMarkdown(node, { ...around, style: style.coded ? { ...style, coded: () => coded++ } : style });
    if (tried.has(md)) continue;
    tried.add(md);
    // A blank block, an empty paragraph say, is written as nothing at all.
    if (md === '' && isBlank(node)) return { md, left: [] };
    const writing = readsAs(md, node, !!style.loose);
    if (writing) return coded ? { ...writing, coded } : writing;
  }
  return null;
}

export type { Fix, Removal } from './fixes.ts';

/**
 * A block as written: its Markdown, the block it says (what the editor shows), and what the editor changes to show it
 * (`fixes.ts`), from the block's start.
 */
export interface Fresh {
  md: string;
  node: PmNode;
  fixes: Fix[];
  /** How many letters in it are written as HTML character references (`Style.coded`), which changes nothing shown. */
  coded?: number;
}

const isList = (node: PmNode) => ['bulletList', 'orderedList', 'taskList'].includes(node.type.name);

/** A changed block as written, by the block and what its neighbours start with (only a list's depends on them). */
const written = new WeakMap<PmNode, Map<string, Fresh>>();

/** A changed block as written: always, with formatting taken off when it can't be written as it is. */
export function writeBlock(node: PmNode, around: Around): Fresh {
  // A block kept as written is Markdown already, edited as text.
  if (node.type.name === 'mdKept') return { md: node.textContent, node, fixes: [] };
  const key = isList(node) ? `${listMarker(around.before)} ${listMarker(around.after)} ${!!around.spread}` : '';
  const known = written.get(node);
  const had = known?.get(key);
  if (had) return had;
  const all = holdsKept(node) ? flatOrFault(node, around) : formatted(node, around);
  written.set(node, (known ?? new Map()).set(key, all));
  return all;
}

/** A changed block written formatted, with as little taken off as it takes; the last resort if even that fails. */
function formatted(node: PmNode, around: Around): Fresh {
  const cells = oneLineCells(node);
  const fitted = fitPieces(cells.node);
  const lines = { node: fitted.node, fixes: [...cells.fixes, ...fitted.fixes] };
  const writing = firstThatReadsBack(lines.node, around);
  if (writing) {
    const { md, left, coded } = writing;
    return { md, node: without(lines.node, left), fixes: [...lines.fixes, ...left], coded };
  }
  const loose = looseFromPieces(lines.node);
  if (loose) {
    const fresh = formatted(loose.node, around);
    return { ...fresh, fixes: [...lines.fixes, ...loose.fixes, ...fresh.fixes] };
  }
  try {
    const fresh = withoutMarks(lines.node, around);
    return { ...fresh, fixes: [...lines.fixes, ...fresh.fixes] };
  } catch {
    return flatOrFault(node, around);
  }
}

/** Whether a text block reads back on its own with no formatting at all. */
function readsPlain(text: PmNode, cell: boolean): boolean {
  const bare: PmNode[] = [];
  text.forEach((child) => {
    bare.push(child.mark([]));
  });
  return firstThatReadsBack(alone(text.type.create(text.attrs, bare), cell), NONE) !== null;
}

/** The text block with some of its pieces kept as written made text: those at these places in it. */
function withText(text: PmNode, places: number[]): PmNode {
  const kids: PmNode[] = [];
  text.forEach((child, offset) => {
    kids.push(places.includes(offset) ? asText(child) : child);
  });
  return text.copy(Fragment.from(kids));
}

/** The pieces of a text block that keep it from reading back whatever is taken off it: one if that's enough, else all. */
function clashing(text: PmNode, cell: boolean): { piece: PmNode; offset: number }[] {
  const all: { piece: PmNode; offset: number }[] = [];
  text.forEach((piece, offset) => {
    if (isPiece(piece)) all.push({ piece, offset });
  });
  if (!all.length || readsPlain(text, cell)) return [];
  const one = all.findLast(({ offset }) => readsPlain(withText(text, [offset]), cell));
  return one ? [one] : all;
}

/**
 * The block with the pieces kept as written that can't be in one line together made text, as `[a`b]` and `[c`d]` can't:
 * between the two it would be code. Null when that isn't what keeps it from reading back.
 */
function looseFromPieces(node: PmNode): { node: PmNode; fixes: Replace[] } | null {
  if (!holds(node, isPiece)) return null;
  const { schema } = node.type;
  const doc = schema.node('doc', null, [node]);
  const fixes: Replace[] = [];
  doc.descendants((text, pos, parent) => {
    if (!text.isTextblock) return true;
    for (const { piece, offset } of clashing(text, !!parent?.type.spec.tableRole))
      fixes.push(textFix(piece, pos + 1 + offset, 'piece'));
    return false;
  });
  fixes.reverse();
  return fixes.length ? { node: applyFixes(new Transform(doc), fixes).doc.firstChild as PmNode, fixes } : null;
}

/** Whether a block holds Markdown kept as written inside it, which the schema doesn't allow and can't be written. */
const holdsKept = (node: PmNode): boolean => holds(node, (child) => child.type.name === 'mdKept');

/** The block as plain text (`flattened`), or an error: plain text always reads back, so it's a fault. */
function flatOrFault(node: PmNode, around: Around): Fresh {
  const flat = flattened(node, around);
  if (!flat) throw new Error(`A ${node.type.name} can't be written even as plain text`);
  return flat;
}

/**
 * A block's text as one plain paragraph: each text block's, a line break between, code's lines as lines, and its
 * pieces kept as written as text.
 */
function plainParagraph(node: PmNode): PmNode {
  const { schema } = node.type;
  const inline: PmNode[] = [];
  const lineBreak = () => inline.push(schema.nodes.hardBreak.create());
  const add = (block: PmNode) => {
    if (inline.length) lineBreak();
    if (block.type.spec.code || isHtmlBlock(block)) {
      (isHtmlBlock(block) ? pieceText(block) : block.textContent).split('\n').forEach((line, i) => {
        if (i) lineBreak();
        if (line) inline.push(schema.text(line));
      });
    } else {
      block.forEach((child) => {
        inline.push(isPiece(child) ? asText(child) : child.mark([]));
      });
    }
  };
  if (node.isTextblock || isHtmlBlock(node)) add(node);
  else {
    node.descendants((child) => {
      if (!child.isTextblock && !isHtmlBlock(child)) return true;
      if (!isBlank(child)) add(child);
      return false;
    });
  }
  return schema.node('paragraph', null, inline);
}

/**
 * The last resort, for a block that can't be written formatted even with marks taken off (each is a writer bug): its
 * text as one plain paragraph, which always reads back, and the editor shows that paragraph in its place (a `flat`
 * fix, named in the notice). Null only if even that doesn't read back.
 */
export function flattened(node: PmNode, around: Around): Fresh | null {
  const flat = plainParagraph(node);
  const writing = firstThatReadsBack(flat, around);
  if (!writing || writing.left.length) return null;
  return { md: writing.md, node: flat, fixes: [{ from: 0, to: node.nodeSize, node: flat, flat: true }] };
}

/** A table cell's blocks as the one paragraph it's written as: their text, a space between. */
function cellLine(cell: PmNode): PmNode {
  const { schema } = cell.type;
  const inline: PmNode[] = [];
  cell.descendants((child) => {
    if (!child.isTextblock) return true;
    if (isBlank(child)) return false;
    if (inline.length) inline.push(schema.text(' '));
    child.forEach((c) => {
      inline.push(child.type.spec.code ? schema.text(c.text ?? '') : c);
    });
    return false;
  });
  return schema.node('paragraph', null, inline);
}

/** A table's fixes, from where they are in the block's own document (the block at 0). */
function tableFixes(table: PmNode, at: number, fixes: Replace[]) {
  const { schema } = table.type;
  let width = 0;
  table.forEach((row) => {
    width = Math.max(width, row.childCount);
  });
  table.forEach((row, offset, r) => {
    const rowAt = at + 1 + offset;
    // The first row is the head, the rest the body, whatever joining rows or tables left them.
    const type = r === 0 ? schema.nodes.tableHeader : schema.nodes.tableCell;
    row.forEach((cell, cellOffset) => {
      const one = cell.childCount === 1 && cell.firstChild?.type.name === 'paragraph';
      const from = rowAt + 1 + cellOffset;
      if (cell.type !== type) {
        const content = one ? cell.content : cellLine(cell);
        fixes.push({ from, to: from + cell.nodeSize, node: type.create(cell.attrs, content) });
      } else if (!one) fixes.push({ from: from + 1, to: from + cell.nodeSize - 1, node: cellLine(cell) });
    });
    // A row shorter than the widest is filled out: GFM drops cells past the head's width, and adds them to a short row.
    const end = rowAt + row.nodeSize - 1;
    for (let i = row.childCount; i < width; i++) {
      fixes.push({ from: end, to: end, node: type.create(null, schema.node('paragraph')) });
    }
  });
}

/**
 * A table as GFM has one: each cell one paragraph (one line), every row as wide as the widest, head cells in the first
 * row only. A cell of several blocks, from Enter or a paste, becomes their text on one line; a short row gets empty
 * cells. The fixes are made from
 * the last back, so each is where it was.
 */
function oneLineCells(node: PmNode): { node: PmNode; fixes: Replace[] } {
  const fixes: Replace[] = [];
  if (node.type.name === 'table') tableFixes(node, 0, fixes);
  else {
    node.descendants((child, pos) => {
      if (child.type.name !== 'table') return true;
      tableFixes(child, pos + 1, fixes);
      return false;
    });
  }
  if (!fixes.length) return { node, fixes };
  fixes.sort((x, y) => y.from - x.from);
  const doc = applyFixes(new Transform(node.type.schema.node('doc', null, [node])), fixes).doc;
  return { node: doc.firstChild as PmNode, fixes };
}

/** A changed block's Markdown. */
export const freshMarkdown = (node: PmNode, around: Around): string => writeBlock(node, around).md;

const NONE: Around = { before: null, after: null };

/** A text block in the block being written: where it is, and whether it's in a table cell (written as one). */
interface TextAt {
  pos: number;
  cell: boolean;
}

/** A mark on a piece of a text block that could be taken off. */
interface Suspect {
  from: number;
  to: number;
  mark: MarkType;
  /** Emphasis on code, the likeliest at fault. */
  code?: boolean;
}

/** How many of the likeliest marks are tried one at a time before the rest are bisected. */
const ONE_AT_A_TIME = 6;

/** Removes marks, keeping a note of each. */
class Stripper {
  readonly tr: Transform;
  readonly removals: Removal[] = [];

  constructor(node: PmNode) {
    this.tr = new Transform(node.type.schema.node('doc', null, [node]));
  }

  get block(): PmNode {
    return this.tr.doc.firstChild as PmNode;
  }

  take({ from, to, mark }: Suspect) {
    this.tr.removeMark(from, to, mark);
    this.removals.push({ from, to, mark: mark.name });
  }
}

function textBlocks(block: PmNode): TextAt[] {
  const out: TextAt[] = [];
  // The block sits at 0 in a document of its own, so a position in it is one from the block's start.
  block.descendants((child, pos, parent) => {
    if (!child.isTextblock) return true;
    if (!child.type.spec.code) out.push({ pos: pos + 1, cell: !!parent?.type.spec.tableRole });
    return false;
  });
  if (block.isTextblock && !block.type.spec.code) out.push({ pos: 0, cell: false });
  return out;
}

/** A text block written on its own, as a one-cell table if it's in a cell. */
function alone(text: PmNode, cell: boolean): PmNode {
  if (!cell) return text;
  const { schema } = text.type;
  return schema.node('table', null, [schema.node('tableRow', null, [schema.node('tableHeader', null, [text])])]);
}

/** The marks on a text block's pieces, the likeliest to be at fault first: emphasis on code, then by kind. */
function suspects(text: PmNode, start: number): Suspect[] {
  const pieces: { from: number; to: number; node: PmNode }[] = [];
  text.forEach((node, offset) => {
    pieces.push({ from: start + offset, to: start + offset + node.nodeSize, node });
  });
  const out: Suspect[] = [];
  const onCode = (p: (typeof pieces)[number]) => p.node.marks.some((m) => m.type.name === 'code');
  for (const p of pieces.filter(onCode)) {
    for (const m of p.node.marks)
      if (EMPHASIS.includes(m.type.name)) out.push({ from: p.from, to: p.to, mark: m.type, code: true });
  }
  for (const name of ['strike', 'italic', 'bold', 'link', 'code']) {
    for (const p of pieces) {
      const m = p.node.marks.find((x) => x.type.name === name);
      if (m && !(onCode(p) && EMPHASIS.includes(name))) out.push({ from: p.from, to: p.to, mark: m.type });
    }
  }
  return out;
}

/** The text block at `at` in the block being stripped. */
const nodeOf = (s: Stripper, at: TextAt) => s.tr.doc.nodeAt(at.pos) as PmNode;

const readsAlone = (s: Stripper, at: TextAt) => firstThatReadsBack(alone(nodeOf(s, at), at.cell), NONE) !== null;

/** Every mark off a text block. */
function stripAll(s: Stripper, at: TextAt) {
  const text = nodeOf(s, at);
  for (const suspect of suspects(text, contentStart(at))) s.take(suspect);
}

/** Where a text block's content starts, in the block's own document. */
const contentStart = (at: TextAt) => at.pos + 1;

/** Each character of a text block's content as the marks on it, so two readings can be compared by place. */
function markedChars(text: PmNode): string[] {
  const out: string[] = [];
  text.forEach((child) => {
    const key = `${child.isText ? '' : child.type.name}:${child.marks.map((m) => m.type.name).join('+')}`;
    for (let i = 0; i < child.nodeSize; i++) out.push(key);
  });
  return out;
}

/** Where, in a text block's content, what its usual writing reads back as first differs from it: 0 if unknown. */
function failureAt(text: PmNode, cell: boolean): number {
  const back = readBlock(blockMarkdown(alone(text, cell), NONE), text.type.schema, standIns(text));
  let read: PmNode | null = null;
  back?.descendants((node) => {
    read ??= node.isTextblock ? node : null;
    return !read;
  });
  if (!read) return 0;
  const want = markedChars(text);
  const got = markedChars(read);
  let i = 0;
  while (i < want.length && want[i] === got[i]) i++;
  return i;
}

/** Suspects with emphasis on code first, then the nearest to `at` first, as a fault is likeliest where it shows. */
function nearestFirst(all: Suspect[], at: number): Suspect[] {
  const away = (x: Suspect) => Math.max(0, x.from - at, at - x.to);
  const onCode = (x: Suspect) => (x.code ? 0 : 1);
  return all
    .map((x, i) => ({ x, i }))
    .sort((p, q) => onCode(p.x) - onCode(q.x) || away(p.x) - away(q.x) || p.i - q.i)
    .map((p) => p.x);
}

/** Whether the text block at `at` reads back on its own with these marks taken off as well. */
function readsWithout(s: Stripper, at: TextAt, taken: Suspect[]): boolean {
  const tr = new Transform(s.tr.doc);
  for (const x of taken) tr.removeMark(x.from, x.to, x.mark);
  return firstThatReadsBack(alone(tr.doc.nodeAt(at.pos) as PmNode, at.cell), NONE) !== null;
}

/**
 * How many of the ordered suspects, from the first, must come off for the block to read back: one at a time for the
 * likeliest, then by halving. All of them always do, as plain text reads back.
 */
function fewestToTake(ordered: Suspect[], works: (n: number) => boolean): number {
  const few = Math.min(ONE_AT_A_TIME, ordered.length);
  for (let n = 1; n <= few; n++) if (works(n)) return n;
  let lo = few;
  let hi = ordered.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (works(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Marks off a text block until it reads back on its own: the likeliest at fault first (emphasis on code, then the
 * nearest to where its reading first goes wrong), as few as that takes, never the whole block's for a fault in one place.
 */
function loosen(s: Stripper, at: TextAt) {
  if (readsAlone(s, at)) return;
  const text = nodeOf(s, at);
  const ordered = nearestFirst(suspects(text, contentStart(at)), contentStart(at) + failureAt(text, at.cell));
  const n = fewestToTake(ordered, (k) => readsWithout(s, at, ordered.slice(0, k)));
  for (const suspect of ordered.slice(0, n)) s.take(suspect);
}

/**
 * The block with formatting taken off until it reads back: from each text block on its own, the fewest marks first,
 * then, if the whole still doesn't (it should), all of it. Plain text always reads back, so this always writes.
 */
function withoutMarks(node: PmNode, around: Around): Fresh {
  const s = new Stripper(node);
  const texts = textBlocks(s.block);
  for (const at of texts) loosen(s, at);
  let writing = firstThatReadsBack(s.block, around);
  if (!writing) {
    for (const at of texts) stripAll(s, at);
    writing = firstThatReadsBack(s.block, around);
  }
  if (!writing) throw new Error(`A ${node.type.name} can't be written as Markdown`);
  for (const r of writing.left) s.take({ ...r, mark: node.type.schema.marks[r.mark] as MarkType });
  return { md: writing.md, node: s.block, fixes: s.removals, coded: writing.coded };
}
