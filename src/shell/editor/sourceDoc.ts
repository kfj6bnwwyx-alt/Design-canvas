// A document's Markdown as the rich editor's document, and back, losing nothing. Each top-level block remembers the
// text it was read from: written back, a block nobody changed is that text exactly, and only a changed one is written
// afresh (`toMd.ts`). So opening a document and closing it changes nothing, and editing one paragraph leaves every
// other byte as it was. A block the editor can't hold as written (`lossless.ts`), or whose Markdown wouldn't read back
// as the same thing, is kept as its text, to be edited as text.

import type { Node as PmNode, Schema } from '@tiptap/pm/model';
import { joinedEnds, type LineEnd, mostlyEnds, withEnding, withoutCr } from '../../shared/lineEnds.ts';
import {
  definitionsIn,
  type MdSpan,
  PARSE_BUDGET,
  parseForEditor,
  parseMarkdownSpans,
  SEPARATOR,
} from '../../shared/markdown.ts';
import { hasStray } from './cleanText.ts';
import { type Fix, shifted } from './fixes.ts';
import { readBlock, writeBlock } from './fresh.ts';
import { keptJson, strictJson } from './fromMd.ts';
import { lastResort, type Part } from './lastResort.ts';
import { isLossless } from './lossless.ts';
import { meaning } from './meaning.ts';
import { holds, isPiece, pieceText, standIns } from './pieces.ts';
import { type Around, blockMarkdown } from './toMd.ts';

export { type Fix, freshMarkdown, type Removal, writeBlock } from './fresh.ts';
export { isBlank, meaning } from './meaning.ts';

/**
 * A top-level block as it was read: the text before it since the last block, its own text, its place, and what it
 * read as there (the canvas's blocks, as JSON), which it must still read as wherever it's moved.
 */
export interface Source {
  lead: string;
  text: string;
  index: number;
  reading?: string;
  /** A list written with blank lines between its items, kept so if it's written again only for its marker. */
  spread?: boolean;
  /** `lead` and `text` as the file has them, when its line endings aren't LF: they're written back as they were. */
  raw?: { lead: string; text: string };
}

/** The blocks' texts, found by the block (unchanged since reading) or by its content (the same again, after undo). */
export interface Sources {
  byNode: WeakMap<PmNode, Source>;
  byContent: Map<string, Source>;
  /** Whatever followed the last block: usually a line end. */
  tail: string;
  /** What the file has after the last block, when its line endings aren't LF. */
  rawTail?: string;
  /** The ending a block written afresh gets: what most of the file's lines have. */
  ending?: LineEnd;
  /** A byte-order mark the file starts with, kept there whatever happens to its first block; or nothing. */
  head?: string;
  /** The document's link and footnote definitions, which any block may use, each with a blank line after it. */
  defs?: string;
}

const contentKey = (node: PmNode) => JSON.stringify(node.toJSON());

/**
 * Whether the block's Markdown, as the editor writes it, reads back as the same block: in whichever way of writing
 * emphasis the editor would use for it (`fresh.ts`), with nothing taken off, so anything the editor wrote opens as
 * formatted text again.
 */
function readsBack(node: PmNode, text: string, schema: Schema): boolean {
  if (blockMarkdown(node, { before: null, after: null }) === text) return true;
  const fresh = writeBlock(node, { before: null, after: null });
  if (fresh.md === text) return true;
  // What Markdown can't tell apart (a mark on a space, two links to one address side by side) needn't match.
  const back = fresh.fixes.length ? null : readBlock(fresh.md, schema, standIns(node));
  return !!back && meaning(back) === meaning(node);
}

/** A piece kept as written with a character in it that the editor takes out of text, so it can't be written afresh. */
const isStray = (node: PmNode) => isPiece(node) && node.attrs.kind !== 'html' && hasStray(pieceText(node));

function editable(span: MdSpan, text: string, schema: Schema): PmNode | null {
  const [only, ...more] = span.blocks;
  if (!only || more.length || !isLossless(span.node)) return null;
  const json = strictJson(only);
  if (!json) return null;
  try {
    const node = schema.nodeFromJSON(json);
    node.check();
    return !holds(node, isStray) && readsBack(node, text, schema) ? node : null;
  } catch {
    return null;
  }
}

/** The document, read: its blocks, and what each was read from. */
export interface ReadDoc {
  doc: PmNode;
  sources: Source[];
  tail: string;
  /** The file's own text after the last block, and the ending most of its lines have: for a file that has CRs. */
  rawTail?: string;
  ending?: LineEnd;
  /** A byte-order mark the file starts with, or nothing. */
  head: string;
  /** The link and footnote definitions, each with a blank line after it, or nothing. */
  defs: string;
}

/**
 * The Markdown as the editor's document, or null when it can't be read as written in time (too long or complex, the
 * parser's budget spent): that's edited as Markdown instead. Blocks
 * checked after `budget` ms are kept as written, which is always safe. A file with CR LF or CR lines is read as LF: nothing
 * in the editor holds a carriage return, and each block remembers the text it was read from as the file has it
 * (`Source.raw`), to be written back as it was.
 */
export function readDoc(body: string, schema: Schema, budget = PARSE_BUDGET): ReadDoc | null {
  const end = performance.now() + budget;
  const spans = parseMarkdownSpans(body, budget);
  if (!spans) return null;
  const crs = body.includes('\r');
  const children: PmNode[] = [];
  const sources: Source[] = [];
  const head = body.charCodeAt(0) === 0xfeff ? body.slice(0, 1) : '';
  let at = head.length;
  const defs: string[] = [];
  for (const span of spans) {
    const own = fileText(body, at, span, crs);
    // The line that keeps two blocks apart is space between them, part of the next one's lead (or the tail).
    if (own.text === SEPARATOR) continue;
    defs.push(...(/^(definition|footnoteDefinition)$/.test(span.node.type) ? [own.text] : definitionsIn(span.node)));
    const node = performance.now() < end ? editable(span, own.text, schema) : null;
    const index = children.push(node ?? schema.nodeFromJSON(keptJson(own.text))) - 1;
    const spread = span.node.type === 'list' && !!span.node.spread;
    sources.push({ lead: own.lead, text: own.text, index, reading: JSON.stringify(span.blocks), spread, raw: own.raw });
    at = span.to;
  }
  const doc = schema.node('doc', null, children.length ? children : [schema.node('paragraph')]);
  const rawTail = body.slice(at);
  const read: ReadDoc = { doc, sources, tail: crs ? withoutCr(rawTail) : rawTail, head, defs: joinedDefs(defs) };
  return crs ? { ...read, rawTail, ending: mostlyEnds(body) } : read;
}

const joinedDefs = (defs: string[]) => defs.map((d) => `${d}\n\n`).join('');

/** A block's space before it and its text as the editor reads them (LF), and as the file has them if that differs. */
function fileText(body: string, at: number, span: MdSpan, crs: boolean) {
  const rawLead = body.slice(at, span.from);
  const raw = body.slice(span.from, span.to);
  if (!crs) return { lead: rawLead, text: raw, raw: undefined };
  return { lead: withoutCr(rawLead), text: withoutCr(raw), raw: { lead: rawLead, text: raw } };
}

/** The sources of a document's top-level blocks, by position: `doc` is the one `readDoc` made, as the editor holds it. */
export function sourcesOf(doc: PmNode, read: ReadDoc): Sources {
  const sources: Sources = {
    byNode: new WeakMap(),
    byContent: new Map(),
    tail: read.tail,
    rawTail: read.rawTail,
    ending: read.ending,
    head: read.head,
    defs: read.defs,
  };
  read.sources.forEach((source, i) => {
    if (i >= doc.childCount) return;
    const child = doc.child(i);
    sources.byNode.set(child, source);
    // A block shown otherwise than it was read (what Markdown can't keep taken out, `cleanText.ts`) is found only as
    // itself: another block with the same text isn't the one in the file.
    if (!child.eq(read.doc.child(i))) return;
    const key = contentKey(child);
    if (!sources.byContent.has(key)) sources.byContent.set(key, source);
  });
  return sources;
}

const found = (node: PmNode, sources: Sources): Source | null =>
  sources.byNode.get(node) ?? sources.byContent.get(contentKey(node)) ?? null;

/** The space before a block kept as written: its own, if the block before it is still the one it followed. */
function leadOf(source: Source, before: Source | null | undefined, first: boolean): string {
  if (first) return source.index === 0 ? source.lead : '';
  if (before && before.index === source.index - 1) return source.lead;
  // Next to another block, a line that kept it apart from the one it followed goes: it's put back if still needed.
  if (source.lead.includes(SEPARATOR)) return '\n\n';
  return (source.lead.match(/\n/g)?.length ?? 0) >= 2 ? source.lead : '\n\n';
}

/** What Markdown reads, by its text: the same few neighbours are checked again at every key. */
const readings = new Map<string, string>();
const READINGS = 20_000;

function reading(md: string): string {
  let known = readings.get(md);
  if (known === undefined) {
    known = JSON.stringify(parseForEditor(md));
    if (readings.size >= READINGS) readings.clear();
    readings.set(md, known);
  }
  return known;
}

/** What a block must read as: what it was read as, if it's kept as written, else what its text reads as alone. */
const meant = (part: Part, defs: string): string =>
  part.reading ?? part.source?.reading ?? reading(`${defs}${part.text}`);

/** Two readings, one after the other. */
const joined = (one: string, other: string) =>
  `${one.slice(0, -1)}${one.length > 2 && other.length > 2 ? ',' : ''}${other.slice(1)}`;

/** Whether a block reads as it's meant to on its own, so what comes before it can't change that. */
const standsAlone = (part: Part, defs: string): boolean => reading(`${defs}${part.text}`) === meant(part, defs);

/**
 * The blocks a block placed after these is read with: back to the last one that reads as meant on its own. A kept
 * block can read as it does only after another (`2020. a year` after indented code is a paragraph, alone a list), so
 * it's read with that one too.
 */
function contextOf(parts: Part[], defs: string): Part[] {
  let from = parts.length - 1;
  while (from > 0 && !standsAlone(parts[from] as Part, defs)) from--;
  return parts.slice(Math.max(from, 0));
}

/**
 * Whether a block written after `chain` (the blocks it's read with, the one before it last), with `lead` between,
 * reads as itself, and they as themselves. Two lists with the same marker would join, as would indented code after a
 * list; a fence never closed would take in all that follows it. Definitions are read before them, as they're used
 * anywhere (before, so a block that runs on unclosed doesn't take them in).
 */
function apart(chain: Part[], lead: string, part: Part, defs: string): boolean {
  let text = defs;
  let want = '[]';
  chain.forEach((p, i) => {
    text += (i ? p.lead : '') + p.text;
    want = joined(want, meant(p, defs));
  });
  return reading(`${text}${lead}${part.text}`) === joined(want, meant(part, defs));
}

/**
 * Whether a block typed into a definition (or several) reads as just that after the blocks before it. It's meant to
 * define: that a reference before it now reads as a link is what it's for, so their readings needn't stay as they were.
 */
function definesApart(chain: Part[], part: Part): boolean {
  if (part.source || part.node.type.name !== 'mdKept') return false;
  let text = '';
  chain.forEach((p, i) => {
    text += (i ? p.lead : '') + p.text;
  });
  const start = text.length + part.lead.length;
  const spans = parseMarkdownSpans(`${text}${part.lead}${part.text}`);
  const before = spans?.filter((sp) => sp.from < start) ?? [];
  const own = spans?.filter((sp) => sp.from >= start) ?? [];
  return (
    !!spans &&
    own.length > 0 &&
    before.every((sp) => sp.to <= start) &&
    own.every((sp) => /^(definition|footnoteDefinition)$/.test(sp.node.type))
  );
}

/** Blocks the editor wrote that end where their text does and can't take in a block after them. */
const SHUT = new Set(['paragraph', 'heading', 'horizontalRule']);

/** How a block that runs to the end of the document when nothing closes it is closed: a fence, raw HTML. */
const CLOSERS: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^ {0,3}(`{3,}|~{3,})/, (m) => m[1] ?? ''],
  [/^ {0,3}<(script|pre|style|textarea)(?=[\s>]|$)/i, (m) => `</${m[1]}>`],
  [/^ {0,3}<!--/, () => '-->'],
  [/^ {0,3}<\?/, () => '?>'],
  [/^ {0,3}<!\[CDATA\[/, () => ']]>'],
  [/^ {0,3}<![A-Za-z]/, () => '>'],
];

/** How many blocks Markdown reads. */
const blockCount = (md: string): number => (JSON.parse(reading(md)) as unknown[]).length;

/** The block's text closed, if it starts something that runs on until it's closed, or opens a fence it leaves open. */
function closed(text: string): string | null {
  const ending = text.endsWith('\n') ? '' : '\n';
  for (const [start, close] of CLOSERS) {
    const m = start.exec(text);
    if (m) return `${text}${ending}${close(m)}`;
  }
  const fence = openFence(text);
  return fence ? `${text}${ending}${fence}` : null;
}

/** The fence a text opens on a line after its first and leaves open at its end (a kept block typed into), or null. */
function openFence(text: string): string | null {
  let open: string | null = null;
  for (const line of text.split('\n').slice(1)) {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) continue;
    const run = m[1] as string;
    if (open === null) {
      // A backtick fence's info can't hold a backtick.
      if (!(run.startsWith('`') && (m[2] ?? '').includes('`'))) open = run;
    } else if (run[0] === open[0] && run.length >= open.length && !(m[2] ?? '').trim()) open = null;
  }
  return open;
}

/** The block written afresh, with what it's next to; null for one kept as written, which can't be. */
function rewritten(part: Part, around: Around): Part | null {
  if (part.node.type.name === 'mdKept') return null;
  const fresh = writeBlock(part.node, part.source?.spread ? { ...around, spread: true } : around);
  const fixes = fresh.fixes.map((f) => shifted(f, part.pos));
  const size = fresh.node.nodeSize;
  return { ...part, text: fresh.md, source: null, fixes, size, reading: undefined, coded: fresh.coded };
}

/** The block before closed, if that keeps the two apart, with this block written afresh if it has to be. */
function closeBefore(parts: Part[], part: Part, next: string | null, defs: string): boolean {
  const prev = parts.at(-1) as Part;
  const shut = closed(prev.text);
  // Closed only if it ran on: one closed already would show the closer as a paragraph of its own.
  if (!shut || blockCount(`${defs}${shut}`) !== blockCount(`${defs}${prev.text}`)) return false;
  const closedPrev = { ...prev, text: shut, reading: reading(`${defs}${shut}`) };
  const earlier = contextOf(parts.slice(0, -1), defs);
  if (earlier.length && !apart(earlier, closedPrev.lead, closedPrev, defs)) return false;
  const chain = [...earlier, closedPrev];
  const fresh = apart(chain, part.lead, part, defs) ? part : rewritten(part, { before: shut, after: next });
  if (!fresh || !apart(chain, fresh.lead, fresh, defs)) return false;
  Object.assign(prev, closedPrev);
  Object.assign(part, fresh);
  return true;
}

/** This block written afresh (another list marker, code fenced), if that keeps it apart from the one before. */
function rewriteThis(parts: Part[], part: Part, next: string | null, defs: string): boolean {
  const fresh = rewritten(part, { before: (parts.at(-1) as Part).text, after: next });
  if (!fresh || !apart(contextOf(parts, defs), fresh.lead, fresh, defs)) return false;
  Object.assign(part, fresh);
  return true;
}

/** The block before written afresh, if that keeps it apart from both its neighbours. */
function rewriteBefore(parts: Part[], part: Part, defs: string): boolean {
  const prev = parts.at(-1) as Part;
  const earlier = contextOf(parts.slice(0, -1), defs);
  const again = rewritten(prev, { before: earlier.at(-1)?.text ?? null, after: part.text });
  if (!again) return false;
  if (earlier.length && !apart(earlier, again.lead, again, defs)) return false;
  if (!apart([...earlier, again], part.lead, part, defs)) return false;
  Object.assign(prev, again);
  return true;
}

/** A line of `<!-- -->` between them, which the reader shows as nothing (`SEPARATOR`). */
function separateWithComment(parts: Part[], part: Part, defs: string): boolean {
  const lead = `\n\n${SEPARATOR}\n\n`;
  if (!apart(contextOf(parts, defs), lead, part, defs)) return false;
  part.lead = lead;
  return true;
}

/** Two blocks that would run together, kept apart, by the least change that does it. */
const separate = (parts: Part[], part: Part, next: string | null, defs: string): boolean =>
  closeBefore(parts, part, next, defs) ||
  rewriteThis(parts, part, next, defs) ||
  rewriteBefore(parts, part, defs) ||
  separateWithComment(parts, part, defs);

/** The first block, reading as it's meant to there: a block that moved to the top can read differently. */
function placeFirst(part: Part, next: string | null, defs: string): boolean {
  if (reading(`${defs}${part.lead}${part.text}`) === meant(part, defs)) return true;
  const fresh = rewritten(part, { before: null, after: next });
  if (!fresh || reading(`${defs}${fresh.text}`) !== meant(fresh, defs)) return false;
  Object.assign(part, fresh, { lead: '' });
  return true;
}

/** Two blocks written afresh that are both of a kind that can't run into another. */
const shut = (prev: Part, part: Part) =>
  !prev.source && !part.source && SHUT.has(prev.node.type.name) && SHUT.has(part.node.type.name);

/** Whether two blocks are the neighbours they were when read, so they're known to stay apart. */
const asRead = (prev: Part, part: Part) =>
  !!prev.source && !!part.source && part.source.index === prev.source.index + 1;

/** A block put after the ones before it so it reads as it's meant to, or an error when nothing does that. */
function place(parts: Part[], part: Part, next: string | null, defs: string) {
  const prev = parts.at(-1);
  part.settled = prev ? !!prev.settled && asRead(prev, part) : part.source?.index === 0;
  if (part.settled) return;
  const fits = () =>
    prev
      ? shut(prev, part) ||
        apart(contextOf(parts, defs), part.lead, part, defs) ||
        definesApart(contextOf(parts, defs), part) ||
        separate(parts, part, next, defs)
      : placeFirst(part, next, defs);
  if (fits() || (readsAsItsText(part, defs) && fits()) || lastResort(parts, part, next, fits)) return;
  throw new Error('Two blocks of the document can’t be written apart');
}

/**
 * The block placed, and moved along by however much placing it changed the size of the one before (written afresh or
 * as plain text), so its fixes are where they'll be once the earlier ones are made.
 */
function placeAfter(parts: Part[], part: Part, next: string | null, defs: string) {
  const prev = parts.at(-1);
  const end = prev ? prev.pos + prev.size : 0;
  place(parts, part, next, defs);
  const moved = prev ? prev.pos + prev.size - end : 0;
  if (!moved) return;
  part.pos += moved;
  part.fixes = part.fixes.map((f) => shifted(f, moved));
}

/**
 * A block shown as its Markdown that read as it did only after the block it followed (`3. three` then `===` is a
 * heading after indented code, alone a list) and has moved: it's meant to read as its text does alone, what it says.
 * False when that's what it was meant as already.
 */
function readsAsItsText(part: Part, defs: string): boolean {
  if (part.node.type.name !== 'mdKept' || standsAlone(part, defs)) return false;
  part.reading = reading(`${defs}${part.text}`);
  return true;
}

/** A fault writing the document (it always writes, short of one), at top-level block `block`. */
export class WriteFault extends Error {
  constructor(
    readonly block: number,
    cause: unknown,
  ) {
    super(`Block ${block + 1} of the document can’t be written`, { cause });
  }
}

/**
 * The document as written: its Markdown, and what the editor changes to show what's written (formatting Markdown can't
 * hold taken off, a table cell made one line), to be applied in order (`applyFixes`).
 */
export interface Written {
  markdown: string;
  fixes: Fix[];
  /** How many letters in blocks written afresh are HTML character references, so the formatting beside them holds. */
  coded: number;
}

/**
 * The document as Markdown: blocks nobody changed exactly as they were written, the rest written afresh, each reading
 * back as itself, with formatting Markdown can't hold taken off (`fresh.ts`). It always writes, short of a fault, which
 * throws: the caller then keeps what's typed as unsaved, never losing it.
 */
export function writeDocument(doc: PmNode, sources: Sources): Written {
  const kept: (Source | null)[] = [];
  doc.forEach((child) => {
    kept.push(found(child, sources));
  });
  // Definitions are read before each block, closed off by a line the reader shows as nothing, so a footnote's doesn't
  // take in indented code after it as its own.
  const defs = sources.defs ? `${sources.defs}${SEPARATOR}\n\n` : '';
  const parts: Part[] = [];
  let pos = 0;
  for (let i = 0; i < doc.childCount; i++) {
    const node = doc.child(i);
    const next = kept[i + 1]?.text ?? null;
    try {
      const part = partOf(node, kept[i] ?? null, parts.at(-1), next, pos);
      if (!part) {
        pos += node.nodeSize;
        continue;
      }
      placeAfter(parts, part, next, defs);
      parts.push(part);
      pos = part.pos + part.size;
    } catch (cause) {
      throw new WriteFault(i, cause);
    }
  }
  const ending = sources.ending ?? '\n';
  const pieces = parts.flatMap((p) => asWritten(p.lead, p.text, p.source, ending));
  return {
    markdown: joinedEnds([sources.head ?? '', ...pieces, sources.rawTail ?? sources.tail]),
    fixes: parts.flatMap((p) => p.fixes),
    coded: parts.reduce((n, p) => n + (p.coded ?? 0), 0),
  };
}

/**
 * A block and the space before it as they're put in the file: as the file has them when they're what was read (a file
 * with CR LF or CR lines, mixed or not, keeps every line it had), else with the file's usual line ending.
 */
function asWritten(lead: string, text: string, source: Source | null, ending: LineEnd): string[] {
  const raw = source?.raw;
  const own = (now: string, was: string, rawWas: string | undefined) =>
    rawWas !== undefined && now === was ? rawWas : withEnding(now, ending);
  return [own(lead, source?.lead ?? '', raw?.lead), own(text, source?.text ?? '', raw?.text)];
}

/** The document as Markdown (`writeDocument`). */
export const writeDoc = (doc: PmNode, sources: Sources): string => writeDocument(doc, sources).markdown;

/** A block as it will be written, as it was or afresh; undefined for a blank one (`isBlank`), written as nothing. */
function partOf(node: PmNode, source: Source | null, prev: Part | undefined, next: string | null, pos: number) {
  const lead = prev ? '\n\n' : '';
  if (!source && node.type.name === 'mdKept') {
    // Kept as written and edited as text: the text is the Markdown.
    return node.textContent
      ? ({
          node,
          text: node.textContent,
          lead,
          source: null,
          edited: true,
          pos,
          size: node.nodeSize,
          fixes: [],
        } as Part)
      : undefined;
  }
  if (source) {
    const lead = leadOf(source, prev?.source, !prev);
    return { node, text: source.text, lead, source, edited: false, pos, size: node.nodeSize, fixes: [] } as Part;
  }
  const fresh = rewritten(
    { node, text: '', lead: '', source: null, edited: true, pos, size: node.nodeSize, fixes: [] },
    {
      before: prev?.text ?? null,
      after: next,
    },
  ) as Part;
  if (!fresh.text) return undefined;
  return { ...fresh, lead };
}
