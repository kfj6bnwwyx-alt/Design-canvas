// Markdown to a small tree of the canvas's own plain data, shared by the shell and the published viewer. It is never
// turned into an HTML string: whoever shows the tree builds elements from it, so nothing in a document can become
// markup. Raw HTML in the source is kept as text, and a link or image only carries an address that is safe to follow.

import type {
  FootnoteDefinition,
  ImageReference,
  Link,
  LinkReference,
  Nodes,
  PhrasingContent,
  Root,
  RootContent,
} from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { parse as parseEvents, preprocess } from 'micromark';
import { gfm } from 'micromark-extension-gfm';
import { MAX_DOC } from './docs.ts';
import { restorer, withoutCr } from './lineEnds.ts';
import { projectImagePath } from './projectImage.ts';

/** How deep blocks and inline marks may nest, and how many nodes one text may become: the rest is dropped. */
export const MAX_DEPTH = 20;
export const MAX_NODES = 20_000;
/**
 * How many nodes a document open over the board may have: more than one of `MAX_DOC` characters in ordinary writing. To
 * be edited formatted no one block of it may be over `MAX_NODES`: the editor reads a changed block again after each
 * pause in the typing, and a larger one would stall it.
 */
export const MAX_OPEN_NODES = 100_000;

export type MdInline =
  /** `html`: raw HTML as it was written, shown as the characters it is; the document editor tells it from text. */
  | { t: 'text'; text: string; html?: true }
  | { t: 'code'; text: string }
  | { t: 'em' | 'strong' | 'del'; children: MdInline[] }
  | { t: 'link'; href: string; children: MdInline[] }
  | { t: 'image'; src: string; alt: string }
  /** A footnote's marker: note number `n`, the `k`th time it's cited. Only `parseDocument` makes one. */
  | { t: 'note'; id: string; n: number; k: number }
  /** A piece of a line the editor keeps as written (`pieceKind`). Only `parseForEditor` and the spans have one. */
  | { t: 'piece'; kind: PieceKind; md: string; def: string }
  | { t: 'br' };

/**
 * What a piece of a line kept as written is: raw HTML, a footnote's marker, a reference (`[a][ref]`, `[ref][]`), one of
 * a single part (`[ref]`), or a link or image with a title.
 */
export type PieceKind = 'html' | 'note' | 'ref' | 'short' | 'titled' | 'link' | 'image';

/** A footnote at the foot of a document: its number, how many times it's cited, and what it says. */
export interface MdNote {
  id: string;
  n: number;
  refs: number;
  children: MdBlock[];
}

export type MdAlign = 'left' | 'right' | 'center' | null;

export interface MdItem {
  /** A task-list item's state, shown read-only; null for an ordinary item. */
  checked: boolean | null;
  children: MdBlock[];
}

export type MdBlock =
  /** `id` is what a link to it (`#id`) names; only `parseDocument` gives one. */
  | { t: 'heading'; depth: 1 | 2 | 3 | 4 | 5 | 6; id?: string; children: MdInline[] }
  | { t: 'paragraph'; children: MdInline[] }
  | { t: 'code'; lang: string; text: string }
  | { t: 'quote'; children: MdBlock[] }
  | { t: 'list'; ordered: boolean; start: number; items: MdItem[] }
  | { t: 'table'; align: MdAlign[]; head: MdInline[][]; rows: MdInline[][][] }
  /** The footnotes cited, in the order they were first cited: after the document, from `parseDocument` only. */
  | { t: 'notes'; items: MdNote[] }
  /** A block of raw HTML as written. Only `parseForEditor` and the spans have one: shown, it's a paragraph of text. */
  | { t: 'html'; md: string }
  | { t: 'hr' };

/** What only a document being shown needs, which a block being edited doesn't: it depends on the whole document. */
interface DocState {
  /** The ids headings have taken, so each is its own. */
  ids: Set<string>;
  /** The footnotes the document defines, by label. */
  notes: Map<string, FootnoteDefinition>;
  /** The footnotes cited so far: their number, and how often. */
  cited: Map<string, { n: number; refs: number }>;
}

interface Ctx {
  nodes: number;
  /** How many nodes there may be, if not `MAX_NODES`. */
  max?: number;
  defs: Map<string, string>;
  doc?: DocState;
  /** The text the nodes were read from, when it's read for the editor, which keeps some pieces of a line as written. */
  source?: string;
}

/** Counts one more node; false once the document has used its share. */
const take = (ctx: Ctx) => ctx.nodes++ < (ctx.max ?? MAX_NODES);

const hasSpaceOrControl = (v: string) =>
  /\s/.test(v) || [...v].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f);

/**
 * An address a link may keep: absolute `http:` or `https:` and nothing else. It must start with the scheme as written
 * and hold no space or control character, so `java\tscript:` and ` javascript:` never get as far as being parsed.
 */
export function safeHref(raw: string): string | null {
  if (hasSpaceOrControl(raw) || !/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The address an image in a document may keep: absolute http(s), by the same rule as a link, or a path to an image in
 * the project (`projectImagePath`), which the canvas serves to a document it shows. What shows the document says how
 * a path becomes a picture, and a viewer that has no such files shows its alt text. The editor keeps an image of the
 * project as written (`lossless.ts` asks `safeHref`), as it does any it can't show.
 */
const safeImageSrc = (raw: string): string | null => safeHref(raw) ?? projectImagePath(raw);

/** Whether an image's address is another site's, rather than a path in the project. */
export const isRemoteImage = (src: string): boolean => /^https?:/i.test(src);

const text = (value: string): MdInline => ({ t: 'text', text: value });

/** The longest id a heading has. */
const MAX_ID = 80;

const plainOf = (nodes: MdInline[]): string =>
  nodes
    .map((n) => {
      if (n.t === 'text' || n.t === 'code') return n.text;
      if (n.t === 'image') return n.alt;
      if (n.t === 'piece') return n.md;
      if (n.t === 'br') return ' ';
      return n.t === 'note' ? '' : plainOf(n.children);
    })
    .join('');

/**
 * A heading's id, made as GitHub makes them: its text lowercased, with what isn't a letter, digit, space, hyphen or
 * underscore taken out and the spaces made hyphens (`What's new?` is `whats-new`), then `-1`, `-2` after a repeat. A
 * heading with nothing to make one from is `section`.
 */
export function headingId(taken: Set<string>, heading: string): string {
  const base =
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
      .trim()
      .replace(/ /g, '-')
      .slice(0, MAX_ID - 6) || 'section';
  let id = base;
  for (let n = 1; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

function collectDefs(node: Nodes, defs: Map<string, string>): Map<string, string> {
  if (node.type === 'definition') {
    if (!defs.has(node.identifier)) defs.set(node.identifier, node.url);
  } else if ('children' in node) {
    for (const child of node.children) collectDefs(child, defs);
  }
  return defs;
}

function inlineChildren(nodes: PhrasingContent[], ctx: Ctx, depth: number): MdInline[] {
  if (depth > MAX_DEPTH) return [];
  const out: MdInline[] = [];
  for (const node of nodes) {
    if (!take(ctx)) break;
    out.push(...inline(node, ctx, depth));
  }
  return out;
}

const mark = (t: 'em' | 'strong' | 'del', kids: PhrasingContent[], ctx: Ctx, depth: number): MdInline[] => [
  { t, children: inlineChildren(kids, ctx, depth + 1) },
];

/**
 * A link within the document, `#id`, as the id a heading may have (`headingId`): what follows the `#`, decoded and
 * lowercased as ids are made, with no space or control character. Null for anything else, and for a bare `#`.
 */
export function safeFragment(raw: string): string | null {
  if (!raw.startsWith('#') || raw.length < 2 || raw.length > MAX_ID * 3 || hasSpaceOrControl(raw)) return null;
  let id: string;
  try {
    id = decodeURIComponent(raw.slice(1)).toLowerCase();
  } catch {
    return null;
  }
  return id && id.length <= MAX_ID && !hasSpaceOrControl(id) ? `#${id}` : null;
}

function linked(url: string | undefined, kids: PhrasingContent[], ctx: Ctx, depth: number): MdInline[] {
  const children = inlineChildren(kids, ctx, depth + 1);
  // A link within the document is only kept when it's a document being shown, which has headings to go to.
  const href = url === undefined ? null : (safeHref(url) ?? (ctx.doc ? safeFragment(url) : null));
  return href ? [{ t: 'link', href, children }] : children;
}

/** `www` or `www.` with no name after it (`www.~`, `www._`): GFM links it, GitHub doesn't, the canvas shows text. */
export const isNamelessWww = (text: string): boolean => /^www(\.?$|\.[^A-Za-z0-9])/i.test(text);

/** Whether a link is written with its text and address apart, `[a.md](a.md)`, and not as one address, bare or in `<>`. */
function isWrittenOut(node: Link, shown: Nodes): boolean {
  const [end, textEnd] = [node.position?.end.offset, shown.position?.end.offset];
  return end !== undefined && textEnd !== undefined && end - textEnd > 1;
}

/**
 * Whether a link is an address in text that GFM made a link of and the canvas shows as that text: one it won't follow
 * (an email, as `mailto:`; `xmpp:`; an address `safeHref` refuses), or `www` with no name after it. Its text is the
 * address, so showing it as text loses nothing.
 */
export function isTextAutolink(node: Link): boolean {
  const [only, ...more] = node.children;
  if (!only || more.length || only.type !== 'text') return false;
  const { value } = only;
  // An email can start `www.` (`www.-@e.f`): that's a mail link, not a `www.` one.
  if (isNamelessWww(value) && !node.url.startsWith('mailto:'))
    return node.url.toLowerCase() === `http://${value.toLowerCase()}`;
  if (safeHref(node.url) !== null) return false;
  // `[www.…](http://www.…)` is how the editor writes such an address as text.
  if (node.url === `http://${value}`) return true;
  return (node.url === value || node.url === `mailto:${value}`) && !isWrittenOut(node, only);
}

function pictured(url: string | undefined, alt: string | null | undefined, ctx: Ctx): MdInline[] {
  // Only a document being shown has the project's files to draw; what the editor reads keeps what it always did.
  const src = url === undefined ? null : (ctx.doc ? safeImageSrc : safeHref)(url);
  return src ? [{ t: 'image', src, alt: alt ?? '' }] : alt ? [text(alt)] : [];
}

/** A footnote's marker: numbered by where it's first cited, or its label as text where there's no note of that name. */
function cite(ctx: Ctx, id: string, label: string): MdInline[] {
  const doc = ctx.doc;
  if (!doc?.notes.has(id)) return [text(`[${label}]`)];
  const seen = doc.cited.get(id) ?? { n: doc.cited.size + 1, refs: 0 };
  seen.refs++;
  doc.cited.set(id, seen);
  return [{ t: 'note', id, n: seen.n, k: seen.refs }];
}

const kindOfReference = (node: LinkReference | ImageReference) => (node.referenceType === 'shortcut' ? 'short' : 'ref');

const addressed = (node: Extract<Nodes, { type: 'link' | 'image' }>): PieceKind | null =>
  safeHref(node.url) === null ? node.type : node.title ? 'titled' : null;

/**
 * Which piece of a line a node is held as in the editor, exactly as written, as its tree has no place for all it says:
 * null for what it shows formatted and for one over two lines (which can't go where a line can't end). A link or image
 * whose address the editor may not hold as one (`safeHref`: a relative path, `mailto:`, `javascript:`) is a piece, so
 * it's in the file as it was and never an address the editor could follow or load.
 */
export function pieceKind(node: Nodes): PieceKind | null {
  if (node.position?.start.line !== node.position?.end.line) return null;
  switch (node.type) {
    case 'footnoteReference':
      return 'note';
    case 'linkReference':
    case 'imageReference':
      return kindOfReference(node);
    case 'link':
      return isTextAutolink(node) ? null : addressed(node);
    case 'image':
      return addressed(node);
    default:
      return null;
  }
}

/** A definition of the label a reference uses, so the reference reads as one away from its document. */
function standInFor(node: PhrasingContent): string {
  if (node.type === 'footnoteReference') return `[^${node.identifier}]: x`;
  return 'identifier' in node ? `[${node.identifier}]: x` : '';
}

/** The node as a piece kept as written, if it's read for the editor and is one. */
function piece(node: PhrasingContent, ctx: Ctx): MdInline | null {
  const kind = ctx.source === undefined ? null : pieceKind(node);
  if (!kind || !node.position) return null;
  const md = ctx.source?.slice(node.position.start.offset, node.position.end.offset) ?? '';
  return { t: 'piece', kind, md, def: standInFor(node) };
}

function inline(node: PhrasingContent, ctx: Ctx, depth: number): MdInline[] {
  const kept = piece(node, ctx);
  return kept ? [kept] : shownInline(node, ctx, depth);
}

function shownInline(node: PhrasingContent, ctx: Ctx, depth: number): MdInline[] {
  switch (node.type) {
    case 'text':
      return [text(node.value)];
    case 'inlineCode':
      return [{ t: 'code', text: node.value }];
    case 'emphasis':
      return mark('em', node.children, ctx, depth);
    case 'strong':
      return mark('strong', node.children, ctx, depth);
    case 'delete':
      return mark('del', node.children, ctx, depth);
    case 'break':
      return [{ t: 'br' }];
    case 'link':
      return linked(isTextAutolink(node) ? undefined : node.url, node.children, ctx, depth);
    case 'linkReference':
      return linked(ctx.defs.get(node.identifier), node.children, ctx, depth);
    case 'image':
      return pictured(node.url, node.alt, ctx);
    case 'imageReference':
      return pictured(ctx.defs.get(node.identifier), node.alt, ctx);
    case 'footnoteReference':
      return cite(ctx, node.identifier, node.label ?? node.identifier);
    // Raw HTML is shown as the characters it was written with.
    case 'html':
      return [{ t: 'text', text: node.value, html: true }];
    default:
      return [];
  }
}

const inlinesOf = (node: { children: PhrasingContent[] }, ctx: Ctx, depth: number) =>
  inlineChildren(node.children, ctx, depth);

function listBlock(node: Extract<RootContent, { type: 'list' }>, ctx: Ctx, depth: number): MdBlock[] {
  const items: MdItem[] = [];
  for (const item of node.children) {
    if (!take(ctx)) break;
    items.push({ checked: item.checked ?? null, children: blocksOf(item.children, ctx, depth + 1) });
  }
  return [{ t: 'list', ordered: node.ordered ?? false, start: node.start ?? 1, items }];
}

function tableBlock(node: Extract<RootContent, { type: 'table' }>, ctx: Ctx, depth: number): MdBlock[] {
  const [first, ...rest] = node.children;
  if (!first) return [];
  const row = (r: typeof first) =>
    r.children.map((cell) => (take(ctx) ? inlineChildren(cell.children, ctx, depth + 1) : []));
  const head = row(first);
  const rows: MdInline[][][] = [];
  for (const r of rest) {
    if (!take(ctx)) break;
    rows.push(row(r));
  }
  return [{ t: 'table', align: (node.align ?? []).map((a) => a ?? null), head, rows }];
}

const HEADING_DEPTHS = [1, 2, 3, 4, 5, 6] as const;

function htmlBlock(md: string, ctx: Ctx): MdBlock[] {
  if (md === SEPARATOR) return [];
  return [ctx.source === undefined ? { t: 'paragraph', children: [text(md)] } : { t: 'html', md }];
}

function block(node: RootContent, ctx: Ctx, depth: number): MdBlock[] {
  switch (node.type) {
    case 'heading': {
      const children = inlinesOf(node, ctx, depth);
      const heading = { t: 'heading' as const, depth: HEADING_DEPTHS[node.depth - 1] ?? 6, children };
      return [ctx.doc ? { ...heading, id: headingId(ctx.doc.ids, plainOf(children)) } : heading];
    }
    case 'paragraph':
      return [{ t: 'paragraph', children: inlinesOf(node, ctx, depth) }];
    case 'code':
      return [{ t: 'code', lang: node.lang ?? '', text: node.value }];
    case 'blockquote':
      return [{ t: 'quote', children: blocksOf(node.children, ctx, depth + 1) }];
    case 'list':
      return listBlock(node, ctx, depth);
    case 'table':
      return tableBlock(node, ctx, depth);
    case 'thematicBreak':
      return [{ t: 'hr' }];
    // Block-level raw HTML is shown as its source text, in a paragraph of its own; but a block that is exactly an empty
    // comment, which the document editor writes to keep two blocks apart (two lists would join), is nothing.
    case 'html':
      return htmlBlock(node.value, ctx);
    case 'definition':
    case 'footnoteDefinition':
    case 'yaml':
      return [];
    default:
      return [];
  }
}

function blocksOf(nodes: RootContent[], ctx: Ctx, depth: number): MdBlock[] {
  if (depth > MAX_DEPTH) return [];
  const out: MdBlock[] = [];
  for (const node of nodes) {
    if (!take(ctx)) break;
    out.push(...block(node, ctx, depth));
  }
  return out;
}

// Bounding the text before the parser sees it. micromark recurses once per container a line opens, so ten thousand
// `>` on one line run the stack out; and several of its steps cost time in proportion to the whole paragraph or the
// whole document each time they happen, so hostile text a few hundred kilobytes long takes minutes. So:
// 1. Line by line, against the crash only: a line opens at most MAX_MARKERS containers, and the next marker is escaped
//    so the rest of the line is text; indentation that would put a marker past column MAX_PREFIX_SPACE shrinks to one
//    space. No ordinary document comes near either.
// 2. Paragraph by paragraph, because the parser reads a paragraph's inline text in one step that can't be stopped: as
//    micromark's own block pass finds them (so code is never touched), a paragraph costs its tokens times its length.
//    Past a budget an ordinary document doesn't come near, a paragraph is cut into pieces of at most PIECE characters.
//    The pass is run again on the result, up to MAX_ROUNDS times, until every paragraph fits; if one still doesn't, the
//    text is shown as it was written.
// 3. Everything else is bounded by time, not by guessing at micromark's costs: the block passes are timed, and each
//    stops once it has used half the time left of PARSE_BUDGET. What it didn't reach is shown as written, after a note
//    saying so. The parse repeats the last pass's work, which fits in the half left over.

const MAX_MARKERS = 8;
const MAX_PREFIX_SPACE = 120;
const PIECE = 256;
const MAX_ROUNDS = 2;
/** Step 2's budget, in tokens times characters: about 250 ms of inline parsing at worst. */
const PARAGRAPH_BUDGET = 60_000_000;

/** Spends `cost` from the budget if there's enough left. */
function spend(budget: { left: number }, cost: number): boolean {
  if (budget.left < cost) return false;
  budget.left -= cost;
  return true;
}

interface Prefix {
  /** The line's indentation and markers as they will be written, with long indentation shrunk. */
  head: string;
  /** Where the rest of the line starts: the content, or the marker that went over the limit. */
  end: number;
  capped: boolean;
  /** How many containers the line opens. */
  markers: number;
}

const isSpace = (c: string | undefined) => c === ' ' || c === '\t';
const isBlank = (line: string) => /^[ \t]*$/.test(line);
const tabStop = (col: number) => col + 4 - (col % 4);

/** True when the line from `at` is a thematic break of `ch`, which is a rule and not a list marker. */
function isBreak(line: string, at: number, ch: string): boolean {
  let count = 0;
  for (let i = at; i < line.length; i++) {
    if (line[i] === ch) count++;
    else if (!isSpace(line[i])) return false;
  }
  return ch !== '+' && count >= 3;
}

/** The whitespace from `at`: where it ends, and the column it ends at. */
function spaceFrom(line: string, at: number, col: number): [number, number] {
  let i = at;
  let c = col;
  while (isSpace(line[i])) c = line[i++] === '\t' ? tabStop(c) : c + 1;
  return [i, c];
}

/** The length of the container marker at `at` (`>`, a bullet, or a number and `.` or `)`), or 0 if there's none. */
function markerAt(line: string, at: number): number {
  const ch = line[at] ?? '';
  if (ch === '>') return 1;
  if (ch === '-' || ch === '+' || ch === '*') {
    const next = line[at + 1];
    return (next !== undefined && !isSpace(next)) || isBreak(line, at, ch) ? 0 : 1;
  }
  return /^\d{1,9}[.)](?=[ \t]|$)/.exec(line.slice(at, at + 11))?.[0].length ?? 0;
}

/** A marker escaped so it is text: `\>`, `\-`, or `12\.`. */
const escapeMarker = (marker: string) =>
  /^\d/.test(marker) ? `${marker.slice(0, -1)}\\${marker.slice(-1)}` : `\\${marker}`;

/** Reads the line's indentation and container markers, up to MAX_MARKERS markers and MAX_PREFIX_SPACE. */
function readPrefix(line: string): Prefix {
  const p: Prefix = { head: '', end: 0, capped: false, markers: 0 };
  let col = 0;
  for (;;) {
    const [at, found] = spaceFrom(line, p.end, col);
    const len = markerAt(line, at);
    if (len === 0) return { ...p, head: p.head + line.slice(p.end, at), end: at };
    // Indentation that would put a marker past MAX_PREFIX_SPACE shrinks to one space, and is read that way.
    const shrink = found > MAX_PREFIX_SPACE && at > p.end;
    p.head += shrink ? ' ' : line.slice(p.end, at);
    if (p.markers === MAX_MARKERS) return { ...p, end: at, capped: true };
    p.head += line.slice(at, at + len);
    p.end = at + len;
    p.markers++;
    col = (shrink ? col + 1 : found) + len;
  }
}

/** One line after step 1: its containers, the marker past the cap if there was one, and the rest. */
interface Line {
  head: string;
  /** The marker that went over the cap, which is escaped; empty if none did. */
  marker: string;
  content: string;
  /** The source line it comes from. */
  src: number;
}

/** Step 1, over the whole text. */
function boundLines(source: string[]): Line[] {
  return source.map((text, src) => {
    const p = readPrefix(text);
    const rest = text.slice(p.end);
    const marker = p.capped ? rest.slice(0, markerAt(rest, 0)) : '';
    return { head: p.head, marker, content: rest.slice(marker.length), src };
  });
}

/** A line as written for the parser; in a code block, with the marker step 1 escaped there put back. */
function lineText(line: Line, inCode: boolean): string {
  return line.head + (inCode || !line.marker ? line.marker : escapeMarker(line.marker)) + line.content;
}

type Events = ReturnType<ReturnType<ReturnType<typeof parseEvents>['document']>['write']>;
type Token = Events[number][1];

/** One line's part of a paragraph (or heading, or table cell): the line, and where in it the text is. */
interface Chunk {
  line: number;
  from: number;
  to: number;
}

interface Blocks {
  /** Lines inside code blocks. */
  code: Set<number>;
  /** The paragraphs and other runs of inline text, each as its chunks. */
  inline: Chunk[][];
}

function chainOf(first: Token, starts: number[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (let t: Token | undefined = first; t; t = t.next) {
    const line = t.start.line - 1;
    const start = starts[line] ?? 0;
    const end = (starts[line + 1] ?? Number.POSITIVE_INFINITY) - 1;
    chunks.push({ line, from: t.start.offset - start, to: Math.min(t.end.offset, end) - start });
  }
  return chunks;
}

function collectBlocks(events: Events, starts: number[], found: Blocks) {
  for (const [kind, token] of events) {
    if (kind !== 'enter') continue;
    if (token.type === 'codeFenced' || token.type === 'codeIndented') {
      for (let l = token.start.line; l <= token.end.line; l++) found.code.add(l - 1);
    } else if ((token.type === 'chunkText' || token.type === 'chunkString') && !token.previous) {
      found.inline.push(chainOf(token, starts));
    }
  }
}

/** Lines written to the parser between looks at the clock, and characters. */
const BATCH = { lines: 16, chars: 4096 };

function batchEnd(lines: string[], from: number): number {
  let end = from;
  let chars = 0;
  while (end < lines.length && end - from < BATCH.lines && chars < BATCH.chars) chars += (lines[end++] ?? '').length;
  return end;
}

/** Whether a line holds more than blank space and list or quote markers. */
const hasContent = (line: string) => !/^(\s*([>*+-]|\d{1,9}[.)]))*\s*$/.test(line);

// Made once: the parser reads them and never writes to them, and making them for every parse was a twentieth of a small one.
const GFM = gfm();
const GFM_TREE = gfmFromMarkdown();

/**
 * micromark's block pass alone, where the code and the paragraphs are. It's given the text a batch of lines at a time
 * and stops at the end of the batch that runs past `deadline`, as if the text ended there: `done` is the lines it read.
 */
function blockPass(lines: string[], deadline: number): Blocks & { done: number } {
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const doc = parseEvents({ extensions: [GFM] }).document();
  const pre = preprocess();
  let done = 0;
  while (done < lines.length && (done === 0 || performance.now() < deadline)) {
    const end = batchEnd(lines, done);
    const batch = lines.slice(done, end).join('\n');
    doc.write(pre(end < lines.length ? `${batch}\n` : batch, undefined, false));
    done = end;
  }
  const events = doc.write(pre('', undefined, true));
  const found = { code: new Set<number>(), inline: [] as Chunk[][], done };
  const flows = new Set(events.map(([, token]) => token._tokenizer).filter((t) => t !== undefined));
  // The paragraphs are found through a field micromark keeps to itself. If an update loses it, nothing would be
  // bounded, so the text is shown as written until this is mended.
  // A text of only list and quote markers (`*`, `1.`, `>`) has no paragraphs, so none is expected.
  if (flows.size === 0 && lines.some(hasContent)) throw new Error('micromark has no flow tokenizer');
  for (const flow of flows) collectBlocks(flow.events, starts, found);
  return found;
}

/**
 * The characters that start an inline construct which looks back or ahead over its paragraph, or which splits the run
 * of text the parser later merges: emphasis, strikethrough, brackets, code, escapes, references, HTML and line ends.
 * Other punctuation is text to the parser, so ordinary prose costs little.
 */
const TOKEN = /[\n!&*<[\\\]_`~]/g;

/**
 * How many tokens a `]` counts for. Each one looks back over the paragraph for a label or footnote it could close, and
 * once the engine has seen a variety of documents that look costs several times what other tokens' work does.
 */
const BRACKET_WEIGHT = 8;

/** What parsing a run of inline text costs at worst: its tokens times its length. */
function costOf(chunks: Chunk[], lines: string[]): { cost: number; length: number } {
  let tokens = chunks.length;
  let length = 0;
  for (const c of chunks) {
    const text = lines[c.line]?.slice(c.from, c.to) ?? '';
    tokens += (text.match(TOKEN)?.length ?? 0) + (BRACKET_WEIGHT - 1) * (text.match(/\]/g)?.length ?? 0);
    length += text.length + 1;
  }
  return { cost: tokens * length, length };
}

/** A piece of a paragraph starting a line of its own, escaped so it can't open a block. */
function neutral(piece: string): string {
  const text = piece.trimStart();
  const len = /^\d/.test(text) ? markerAt(text, 0) : 0;
  if (len > 0) return escapeMarker(text.slice(0, len)) + text.slice(len);
  return /^[!-/:-@[-`{-~]/.test(text) ? `\\${text}` : text;
}

/** Text in pieces short enough that, with an escape before and a line end after, each is at most PIECE long. */
function cut(text: string): string[] {
  const pieces: string[] = [];
  for (let i = 0; i < text.length; ) {
    let end = Math.min(text.length, i + PIECE - 2);
    if (/[\uD800-\uDBFF]/.test(text[end - 1] ?? '') && end < text.length) end--;
    pieces.push(text.slice(i, end));
    i = end;
  }
  return pieces;
}

/** The chunk's line cut into pieces, each after a blank line in the same quotes and at the same indentation. */
function cutLine(line: string, c: Chunk): string {
  const prefix = line.slice(0, c.from);
  const blank = '>'.repeat(prefix.split('>').length - 1);
  const indent = prefix.replace(/[^>\s]/g, ' ');
  const [first = '', ...rest] = cut(line.slice(c.from, c.to));
  return prefix + first + rest.map((piece) => `\n${blank}\n${indent}${neutral(piece)}`).join('') + line.slice(c.to);
}

/** Cuts a paragraph into pieces of at most PIECE characters: a blank line between, and long lines cut too. */
function cutParagraph(chunks: Chunk[], lines: string[], edits: Map<number, string>) {
  let run = 0;
  for (const c of chunks) {
    const line = lines[c.line] ?? '';
    if (edits.has(c.line)) return;
    const length = c.to - c.from;
    let edited = line;
    if (run > 0 && run + length > PIECE) {
      edited = `${'>'.repeat(line.slice(0, c.from).split('>').length - 1)}\n${line}`;
      run = 0;
    }
    if (length > PIECE) edited = edited.slice(0, edited.length - line.length) + cutLine(line, c);
    run = length > PIECE ? length % PIECE : run + length;
    if (edited !== line) edits.set(c.line, edited);
  }
}

/** The text being bounded: its lines, and the source line each comes from. */
interface Work {
  lines: string[];
  src: number[];
}

/** Step 2, one round: the lines with every paragraph past the budget cut; null when none is. */
function cutParagraphs(work: Work, blocks: Blocks, budget: { left: number }): Work | null {
  const { lines, src } = work;
  const edits = new Map<number, string>();
  for (const chunks of blocks.inline) {
    const { cost, length } = costOf(chunks, lines);
    if (length > PIECE && !spend(budget, cost)) cutParagraph(chunks, lines, edits);
  }
  if (edits.size === 0) return null;
  const split = lines.map((line, i) => (edits.get(i) ?? line).split('\n'));
  return { lines: split.flat(), src: split.flatMap((parts, i) => parts.map(() => src[i] ?? 0)) };
}

/** The work up to the source line that `line` comes from: a source line is kept whole or not at all. */
function upTo(work: Work, line: number): Work {
  const stop = work.src[line] ?? Number.POSITIVE_INFINITY;
  const keep = work.src.findIndex((s) => s >= stop);
  if (keep < 0) return work;
  return { lines: work.lines.slice(0, keep), src: work.src.slice(0, keep) };
}

const sourceLines = (source: string) => source.slice(0, MAX_DOC).replace(/\r\n?/g, '\n').split('\n');

/**
 * Runs the block pass over the work, given half the time that's left: the other half is for the passes after it, which
 * are over the same lines or fewer, and for the parse itself. If it runs out, the work ends where the pass stopped.
 */
function measured(work: Work, end: number): { work: Work; blocks: Blocks } {
  const now = performance.now();
  const blocks = blockPass(work.lines, now + (end - now) / 2);
  return { work: blocks.done < work.lines.length ? upTo(work, blocks.done) : work, blocks };
}

/** The inline budget left for the rest of the document, which every part of it draws on. */
interface Spent {
  left: number;
}

/**
 * Whether the text is too small to need the block pass, which costs as much as parsing it does. It is when the pass
 * could change nothing: the text fits the pass's first batch, which is read whatever the clock says; no run of inline
 * text in it can be longer than PIECE, where step 2 starts counting, even with every character a run of its own; and
 * step 1 escaped no marker, so where the code is makes no difference.
 */
function isSmall(source: string[], bounded: Line[]): boolean {
  if (source.length > BATCH.lines) return false;
  let chars = source.length;
  for (const line of source) chars += line.length;
  return chars * 2 <= PIECE && !bounded.some((l) => l.marker);
}

/**
 * The text as the parser will be given it, and how many source lines it covers: the rest didn't fit before `end` and
 * is shown as written. Throws if it couldn't be bounded, so it's all shown as written.
 */
function boundText(source: string[], end: number, spent: Spent): { text: string; lines: number } {
  let bounded = boundLines(source);
  if (isSmall(source, bounded))
    return { text: bounded.map((l) => lineText(l, false)).join('\n'), lines: source.length };
  const toWork = (code: Set<number>) => ({
    lines: bounded.map((l, i) => lineText(l, code.has(i))),
    src: bounded.map((l) => l.src),
  });
  let { work, blocks } = measured(toWork(new Set()), end);
  if (bounded.some((l) => l.marker)) {
    bounded = bounded.slice(0, work.lines.length);
    ({ work, blocks } = measured(toWork(blocks.code), end));
  }
  for (let round = 0; round <= MAX_ROUNDS; round++) {
    const budget = { left: spent.left };
    const cut = cutParagraphs(work, blocks, budget);
    if (!cut) {
      spent.left = budget.left;
      return { text: work.lines.join('\n'), lines: (work.src.at(-1) ?? -1) + 1 };
    }
    if (round === MAX_ROUNDS) break;
    ({ work, blocks } = measured(cut, end));
  }
  throw new Error('Markdown too costly to parse');
}

/**
 * Milliseconds the block passes may take in all. The parse after them repeats the last one's work, which is at most
 * half of what was left, so parsing takes about this long at most, plus the inline text step 2 bounds.
 */
export const PARSE_BUDGET = 1500;

/** The text exactly as the parser is given it, for tests: an ordinary document comes back unchanged. */
export const boundMarkdown = (source: string, budget = PARSE_BUDGET) =>
  boundText(sourceLines(source), performance.now() + budget, { left: PARAGRAPH_BUDGET }).text;

/** A parsed tree as the canvas's blocks, with its reference links resolved and its size capped. */
export function blocksOfTree(tree: Root, shown = false): MdBlock[] {
  const doc = shown ? { ids: new Set<string>(), notes: footnotesIn(tree, new Map()), cited: new Map() } : undefined;
  const ctx: Ctx = { nodes: 0, max: shown ? MAX_OPEN_NODES : MAX_NODES, defs: new Map(), doc };
  collectDefs(tree, ctx.defs);
  const blocks = blocksOf(tree.children, ctx, 0);
  return doc ? [...blocks, ...notesBlock(ctx, doc)] : blocks;
}

/** The footnote definitions anywhere in the tree, the first of a label standing. */
function footnotesIn(node: Nodes, found: Map<string, FootnoteDefinition>): Map<string, FootnoteDefinition> {
  if (node.type === 'footnoteDefinition') {
    if (!found.has(node.identifier)) found.set(node.identifier, node);
  } else if ('children' in node) {
    for (const child of node.children) footnotesIn(child, found);
  }
  return found;
}

/**
 * The footnotes that were cited, as a block at the foot of the document, numbered as first cited. A note can cite
 * another, which is then numbered after those before it. One that nothing cites isn't shown, as on GitHub.
 */
function notesBlock(ctx: Ctx, doc: DocState): MdBlock[] {
  const items: MdNote[] = [];
  for (const [id, seen] of doc.cited) {
    if (!take(ctx)) break;
    // `cited` grows as notes are read, and a map is walked to its end as it grows.
    items.push({ id, n: seen.n, refs: seen.refs, children: blocksOf(doc.notes.get(id)?.children ?? [], ctx, 1) });
  }
  // How often each is cited is known only once every note has been read.
  for (const item of items) item.refs = doc.cited.get(item.id)?.refs ?? item.refs;
  return items.length ? [{ t: 'notes', items }] : [];
}

const parse = (text: string): Root => fromMarkdown(text, { extensions: [GFM], mdastExtensions: [GFM_TREE] });

// Parts. micromark closes a list or quote by rewriting the document's events so far, so a long document of ordinary
// lists takes time in proportion to its length squared: 200 KB of them takes over a second. So the document is parsed
// in parts, each a few kilobytes, cut where nothing can carry on from one part to the next: before a line at column 0
// that follows a blank line and doesn't start a list item, which closes every quote and list, and outside a fenced
// block or an HTML block that runs on past blank lines. Two things do reach across parts, and are put back:
// - a reference link's definition, and a footnote's, can be anywhere: a part that uses one defined elsewhere is parsed
//   again with a stand-in definition after it (the address comes from the real one);
// - if a part still ends in an open fenced or HTML block, the scan was wrong, so the rest is parsed as one part.

/** Characters a part grows to before it's cut at the next place it may be. */
const PART = 4096;

const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** The line that ends an HTML block of the kinds that run past blank lines, if `line` starts one. */
function htmlEnd(line: string): RegExp | null {
  const start = /^ {0,3}<(?:(script|pre|style|textarea)(?=[\s>]|$)|(!--)|(\?)|(![A-Za-z])|(!\[CDATA\[))/i.exec(line);
  if (!start) return null;
  const [, raw, comment, instruction, declaration] = start;
  const end = raw
    ? /<\/(script|pre|style|textarea)>/i
    : comment
      ? /-->/
      : instruction
        ? /\?>/
        : declaration
          ? />/
          : /\]\]>/;
  return end.test(line.slice(start[0].length)) ? null : end;
}

/** Whether a block of raw HTML of a kind that runs past blank lines never closes, so it takes in all that follows it. */
export function runsOn(html: string): boolean {
  const [first = '', ...rest] = html.split('\n');
  const end = htmlEnd(first);
  return !!end && !rest.some((line) => end.test(line));
}

/** The closing fence for an opening one at `line`, or null if it isn't one. */
function fenceEnd(line: string): RegExp | null {
  const open = FENCE.exec(line)?.[1];
  if (!open || (open[0] === '`' && line.slice(line.indexOf(open) + open.length).includes('`'))) return null;
  return new RegExp(`^ {0,3}${open[0] === '`' ? '`' : '~'}{${open.length},}[ \\t]*$`);
}

/** Whether a part may start at line `i`. */
const mayStart = (lines: string[], i: number) => {
  const line = lines[i] ?? '';
  return isBlank(lines[i - 1] ?? 'x') && !isBlank(line) && !isSpace(line[0]) && (line[0] === '>' || !markerAt(line, 0));
};

/** Where the parts start: at 0, then at each place a part may start once it's PART characters long. */
function partStarts(lines: string[]): number[] {
  const starts = [0];
  let open: RegExp | null = null;
  let size = 0;
  lines.forEach((line, i) => {
    size += line.length + 1;
    if (open) {
      if (open.test(line)) open = null;
      return;
    }
    if (size > PART && mayStart(lines, i)) {
      starts.push(i);
      size = line.length + 1;
    }
    open = fenceEnd(line) ?? htmlEnd(line);
  });
  return starts;
}

/** One part parsed: its tree's top-level nodes, the source lines it covers, and what it defines. */
interface Part {
  from: number;
  lines: number;
  nodes: RootContent[];
  text: string;
  defs: Set<string>;
  notes: Set<string>;
}

/** Whether the part's text ends in a fenced or HTML block that was never closed, so it would run on into the next. */
function endsOpen(nodes: RootContent[], text: string): boolean {
  const last = nodes.at(-1);
  if (!last?.position || (last.type !== 'code' && last.type !== 'html')) return false;
  const lines = text.split('\n');
  const first = lines[last.position.start.line - 1] ?? '';
  const end = last.type === 'code' ? fenceEnd(first) : htmlEnd(first);
  if (!end) return false;
  const final = last.position.end.line;
  return final === last.position.start.line || !end.test(lines[final - 1] ?? '');
}

/** The footnotes defined anywhere in the tree. */
function footnotesOf(node: Nodes, found: Set<string>): Set<string> {
  if (node.type === 'footnoteDefinition') found.add(node.identifier);
  if ('children' in node) for (const child of node.children) footnotesOf(child, found);
  return found;
}

function parsePart(lines: string[], from: number, end: number, spent: Spent, stand: string[] = []): Part {
  const bounded = boundText(lines, end, spent);
  const text = stand.length > 0 ? `${bounded.text}\n\n${stand.join('\n')}` : bounded.text;
  const nodes = parse(text).children;
  // The stand-in definitions are the last nodes, and are dropped.
  for (let n = 0; n < stand.length && /^(definition|footnoteDefinition)$/.test(nodes.at(-1)?.type ?? ''); n++)
    nodes.pop();
  // Definitions count wherever they are, in a quote or list item too.
  const defs = new Set(collectDefs({ type: 'root', children: nodes }, new Map()).keys());
  const notes = footnotesOf({ type: 'root', children: nodes }, new Set());
  return { from, lines: bounded.lines, nodes, text: bounded.text, defs, notes };
}

/** The labels defined elsewhere that the part's text may use, as stand-in definitions. */
function standIns(part: Part, defs: Set<string>, notes: Set<string>): string[] {
  // Folded as micromark folds a label (`ß` becomes `ss`), so a label matches however it's spelled; a stray match only
  // costs a parse.
  const text = part.text
    .replace(/[\t\n\r ]+/g, ' ')
    .toLowerCase()
    .toUpperCase()
    .toLowerCase();
  const used = (id: string, own: Set<string>) => !own.has(id) && text.includes(id.toLowerCase());
  return [
    ...[...defs].filter((id) => used(id, part.defs)).map((id) => `[${id}]: x`),
    ...[...notes].filter((id) => used(id, part.notes)).map((id) => `[^${id}]: x`),
  ];
}

/** The document's parts, parsed in turn until the time is spent. */
function readParts(lines: string[], end: number, spent: Spent): Part[] {
  const starts = [...partStarts(lines), lines.length];
  const parts: Part[] = [];
  for (let i = 0; i + 1 < starts.length && (i === 0 || performance.now() < end); i++) {
    const from = starts[i] ?? 0;
    const to = starts[i + 1] ?? lines.length;
    let part = parsePart(lines.slice(from, to), from, end, spent);
    if (part.lines === to - from && to < lines.length && endsOpen(part.nodes, part.text)) {
      part = parsePart(lines.slice(from), from, end, spent);
      i = starts.length;
    }
    parts.push(part);
    if (part.from + part.lines < Math.min(to, lines.length)) break;
  }
  return parts;
}

/** Parses again, with stand-in definitions, each part that may use a label defined in another. */
function addStandIns(parts: Part[], lines: string[], end: number, spent: Spent) {
  const defs = new Set(parts.flatMap((p) => [...p.defs]));
  const notes = new Set(parts.flatMap((p) => [...p.notes]));
  for (const [i, part] of parts.entries()) {
    const stand = standIns(part, defs, notes);
    if (stand.length === 0 || endsOpen(part.nodes, part.text) || performance.now() > end) continue;
    const again = parsePart(lines.slice(part.from, part.from + part.lines), part.from, end, spent, stand);
    if (again.lines === part.lines) parts[i] = again;
  }
}

/** The document's parts, and how many source lines they cover. */
function parseParts(lines: string[], end: number): { parts: Part[]; covered: number } {
  const spent = { left: PARAGRAPH_BUDGET };
  const parts = readParts(lines, end, spent);
  if (parts.length > 1) addStandIns(parts, lines, end, spent);
  const last = parts.at(-1);
  return { parts, covered: last ? last.from + last.lines : 0 };
}

/** The definitions anywhere in a node, each on a line of its own as if it stood alone. */
export function definitionsIn(node: Nodes): string[] {
  const links = [...collectDefs(node, new Map())].map(([id, url]) => `[${id}]: <${url.replace(/[\\<>&]/g, '\\$&')}>`);
  return [...links, ...[...footnotesOf(node, new Set())].map((id) => `[^${id}]: x`)];
}

/** Said before the part of a document there wasn't time to read, so it isn't taken for broken Markdown. */
export const REST_NOTE = 'The rest is shown without formatting: it is too long or complex to read in time.';

/**
 * Markdown (GitHub flavoured) as blocks. Text over `MAX_DOC` is cut first, and the rest is bounded as above, so a huge
 * or hostile file can't stall the board. It never throws: if the parser fails anyway, or the text can't be bounded, it
 * is shown as written.
 */
export const parseMarkdown = (source: string, budget = PARSE_BUDGET): MdBlock[] =>
  parseWith(source, budget, (parts) => blocksOfTree(wholeOf(parts)));

/**
 * A document as it is shown: `parseMarkdown`, with what depends on the whole of it. Headings have ids, and a link to
 * one (`[text](#id)`) is kept. The editor reads blocks one at a time, so it uses `parseMarkdown`.
 */
export const parseDocument = (source: string, budget = PARSE_BUDGET): MdBlock[] =>
  parseWith(source, budget, (parts) => blocksOfTree(wholeOf(parts), true));

/** Markdown as the document editor reads it: `parseMarkdown`, with the pieces of a line it keeps as written. */
export const parseForEditor = (source: string, budget = PARSE_BUDGET): MdBlock[] =>
  parseWith(source, budget, heldBlocks);

const wholeOf = (parts: Part[]): Root => ({ type: 'root', children: parts.flatMap((p) => p.nodes) });

/** The text a part's nodes were read from, as their places count it: the parser drops a byte-order mark it starts with. */
const readFrom = (part: Part): string => part.text.replace(/^\uFEFF/, '');

function heldBlocks(parts: Part[]): MdBlock[] {
  // Two of the largest blocks a document may hold are read together, to see they stay apart.
  const ctx: Ctx = { nodes: 0, max: MAX_OPEN_NODES, defs: collectDefs(wholeOf(parts), new Map()) };
  return parts.flatMap((part) => {
    ctx.source = readFrom(part);
    return blocksOf(part.nodes, ctx, 0);
  });
}

function parseWith(source: string, budget: number, read: (parts: Part[]) => MdBlock[]): MdBlock[] {
  const lines = sourceLines(source);
  try {
    const { parts, covered } = parseParts(lines, performance.now() + budget);
    const blocks = read(parts);
    const rest = lines.slice(covered).join('\n');
    if (!rest.trim()) return blocks;
    const note: MdBlock = { t: 'paragraph', children: [{ t: 'em', children: [text(REST_NOTE)] }] };
    return [...blocks, note, { t: 'code', lang: '', text: rest }];
  } catch {
    return [{ t: 'code', lang: '', text: source.slice(0, MAX_DOC) }];
  }
}

/** A line that keeps two blocks apart and shows nothing: the only raw HTML that isn't shown as text. */
export const SEPARATOR = '<!-- -->';

/** One top-level block as written: where it is in the source, the parser's node, and the canvas's blocks for it. */
export interface MdSpan {
  from: number;
  to: number;
  node: RootContent;
  /** What `parseForEditor` makes of it: none for a definition, one block otherwise. */
  blocks: MdBlock[];
}

const lineStarts = (lines: string[]): number[] => {
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  return starts;
};

/** One block for the editor. Null if its nodes are too many, by themselves or with those before them. */
function editedBlock(node: RootContent, ctx: Ctx): MdBlock[] | null {
  const before = ctx.nodes;
  const blocks = block(node, ctx, 0);
  return ctx.nodes - before > MAX_NODES || ctx.nodes > MAX_OPEN_NODES ? null : blocks;
}

/**
 * A part's nodes as spans of the whole source, or null if bounding changed its text, so offsets wouldn't match, or if
 * there are too many.
 */
function partSpans(part: Part, lines: string[], starts: number[], ctx: Ctx): MdSpan[] | null {
  if (part.text !== lines.slice(part.from, part.from + part.lines).join('\n')) return null;
  const base = starts[part.from] ?? 0;
  ctx.source = readFrom(part);
  const spans: MdSpan[] = [];
  for (const node of part.nodes) {
    const at = node.position;
    if (at?.start.offset === undefined || at.end.offset === undefined) return null;
    const blocks = editedBlock(node, ctx);
    if (!blocks) return null;
    spans.push({ from: base + at.start.offset, to: base + at.end.offset, node, blocks });
  }
  return spans;
}

/**
 * Whether the spans are in order, apart, and cover the source with only blank space between them. The parser can give
 * blocks that overlap (a definition and a setext heading after it both start at the definition); an editor writing
 * each block's text back would then write the overlap twice.
 */
function tiles(source: string, spans: MdSpan[]): boolean {
  let at = 0;
  for (const span of spans) {
    if (span.from < at || span.to < span.from || source.slice(at, span.from).trim()) return false;
    at = span.to;
  }
  return !source.slice(at).trim();
}

/**
 * The document's top-level blocks with where each is in the source, for an editor that keeps what it doesn't change
 * exactly as written. Null unless the whole text was read as written: over `MAX_DOC`, changed by bounding, past the
 * time budget, with more nodes than `MAX_OPEN_NODES` (or `MAX_NODES` in one block), or with blocks that overlap; such a
 * text is better edited as Markdown.
 */
export function parseMarkdownSpans(source: string, budget = PARSE_BUDGET): MdSpan[] | null {
  if (!source.includes('\r')) return spansWithMark(source, budget);
  // Lines ending CR LF, or CR alone, are read as LF, the offsets given being the text's own.
  const at = restorer(source);
  return (
    spansWithMark(withoutCr(source), budget)?.map((span) => ({ ...span, from: at(span.from), to: at(span.to) })) ?? null
  );
}

function spansWithMark(source: string, budget: number): MdSpan[] | null {
  // A byte-order mark the parser drops: the blocks are read after it, and it's left before the first.
  if (source.charCodeAt(0) !== 0xfeff) return spansOf(source, budget);
  return spansOf(source.slice(1), budget)?.map((span) => ({ ...span, from: span.from + 1, to: span.to + 1 })) ?? null;
}

function spansOf(source: string, budget: number): MdSpan[] | null {
  if (source.length > MAX_DOC || source.includes('\r')) return null;
  const lines = source.split('\n');
  try {
    const { parts, covered } = parseParts(lines, performance.now() + budget);
    if (lines.slice(covered).join('\n').trim()) return null;
    const ctx: Ctx = { nodes: 0, max: MAX_OPEN_NODES, defs: new Map() };
    collectDefs(wholeOf(parts), ctx.defs);
    const starts = lineStarts(lines);
    const spans: MdSpan[] = [];
    for (const part of parts) {
      const found = partSpans(part, lines, starts, ctx);
      if (!found) return null;
      spans.push(...found);
    }
    return tiles(source, spans) ? spans : null;
  } catch {
    return null;
  }
}
