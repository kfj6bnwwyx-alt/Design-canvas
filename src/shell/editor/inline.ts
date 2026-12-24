// A block's inline content (text with marks, images, hard breaks) as Markdown. ProseMirror keeps marks as a set on
// each piece of text; Markdown nests them. Each mark is opened where it starts and wraps as long a run as it covers,
// the longest first, so `**bold *and italic***` comes out as it would be written by hand.

import type { Mark, Node as PmNode } from '@tiptap/pm/model';
import { safeHref } from '../../shared/markdown.ts';
import { altText, codeSpan, destination, escapeText, type TextPlace, writable } from './escape.ts';
import { isCheckbox, isPiece, isShort, pieceText } from './pieces.ts';

/** A piece of inline content with the marks around it, code aside: code is how a piece is written, not a wrapper. */
interface Piece {
  node: PmNode;
  marks: readonly Mark[];
  /** Its first or last character written as a character reference (`Style.coded`). */
  coded?: { first: boolean; last: boolean };
}

/** Wrappers, outermost first when two cover the same run. */
const ORDER = ['link', 'bold', 'italic', 'strike'];

const wrappers = (node: PmNode): readonly Mark[] => node.marks.filter((m) => ORDER.includes(m.type.name));

const runLength = (pieces: Piece[], from: number, mark: Mark): number => {
  let n = 0;
  while (from + n < pieces.length && mark.isInSet(pieces[from + n]?.marks ?? [])) n++;
  return n;
};

/**
 * The mark to open at `i`: of those not open yet, the one that covers the longest run, links first on a tie. Split:
 * the outermost, around this piece alone, so each piece has its own delimiters (links still cover their whole run).
 * Short: the one that covers the shortest run.
 */
function nextMark(
  pieces: Piece[],
  i: number,
  open: readonly Mark[],
  { split, links, short }: Style,
): { mark: Mark; length: number } | null {
  let best: { mark: Mark; length: number } | null = null;
  const marks = [...(pieces[i]?.marks ?? [])]
    .filter((m) => !m.isInSet(open))
    .sort((a, b) => ORDER.indexOf(a.type.name) - ORDER.indexOf(b.type.name));
  for (const mark of marks) {
    const run = runLength(pieces, i, mark);
    const length = split && (links || mark.type.name !== 'link') ? 1 : run;
    if (!best || (short ? length < best.length : length > best.length)) best = { mark, length };
    if (split) break;
  }
  return best;
}

/** How emphasis is written. The other ways are tried when the first doesn't read back (`sourceDoc.ts`). */
export interface Style {
  em: '*' | '_';
  strong: '**' | '__';
  /** Each piece of text in its own delimiters, rather than one pair around the longest run. */
  split?: boolean;
  /** With `split`, each piece in a link of its own too: `[**a.**](u)[b](u)`, where `[**a.**b](u)` can't close. */
  links?: boolean;
  /** The mark around the shortest run outermost: `~~*on.*~~*e*`, where neither `*~~on.~~e*` nor `*~~on.~~*` closes. */
  short?: boolean;
  /**
   * Punctuation at either end of emphasised text left out of the emphasis: `**Note:**text` can't be written, as `**`
   * after a colon and before a letter doesn't close, but `**Note**:text` can. Tried last (`sourceDoc.ts`).
   */
  loose?: boolean;
  /**
   * A letter against emphasis that ends in punctuation or code written as its HTML character reference: `**Note:**text`
   * isn't bold, but `**Note:**&#116;ext` is, since what the `**` is next to in the file is then an `&` and not a letter.
   * It reads as the same letter everywhere. A tag (`<strong>`) would be shown as text to a reader. Called for each letter.
   */
  coded?: () => void;
  /**
   * A space, as an entity, before raw HTML that starts a line, where `<div>` would open a block of HTML and not be a
   * piece of the text, and before a reference `[x]` there, which would be an item's checkbox. A space there shows
   * nothing.
   */
  guarded?: boolean;
}

export const STYLE: Style = { em: '*', strong: '**' };

interface Ctx {
  place: TextPlace;
  style: Style;
}

/** Whether a piece kept as written could be read as something else where a line starts (`Style.guarded`). */
export const opensBlock = (piece: PmNode): boolean => piece.attrs.kind === 'html' || isCheckbox(piece);

/** Text, already escaped, with its first or last character as a character reference, where it's one that needs no escape. */
function codedEdges(md: string, { coded }: Piece, { style }: Ctx): string {
  if (!coded || !style.coded) return md;
  const chars = [...md];
  const code = (i: number) => {
    const c = chars[i];
    if (!c || !isLetter(c)) return;
    chars[i] = `&#${c.codePointAt(0)};`;
    style.coded?.();
  };
  if (coded.first) code(0);
  if (coded.last && !(coded.first && chars.length === 1)) code(chars.length - 1);
  return chars.join('');
}

function leaf(piece: Piece, lineStart: boolean, ctx: Ctx): string {
  const { node } = piece;
  if (node.type.name === 'hardBreak') return ctx.place === 'flow' ? '\\\n' : ' ';
  if (node.type.name === 'mdImage') {
    const src = safeHref(String(node.attrs.src ?? ''));
    return src ? `![${altText(String(node.attrs.alt ?? ''))}](${inPlace(destination(src), ctx.place)})` : '';
  }
  if (isPiece(node)) return `${lineStart && ctx.style.guarded && opensBlock(node) ? '&#32;' : ''}${pieceText(node)}`;
  const text = node.text ?? '';
  if (node.marks.some((m) => m.type.name === 'code')) return codeSpan(text, ctx.place);
  return codedEdges(
    escapeText(text, lineStart, ctx.place, !node.marks.some((m) => m.type.name === 'link')),
    piece,
    ctx,
  );
}

/** The run as plain text, if it's nothing but text with no marks besides the ones around it: for `<https://…>`. */
function plainText(pieces: Piece[], around: readonly Mark[]): string | null {
  const [only, ...rest] = pieces;
  if (!only || rest.length || !only.node.isText || only.node.marks.some((m) => !m.isInSet(around))) return null;
  return only.node.text ?? null;
}

/** An address as written where it goes: in a table cell, a `|` would end the cell. */
const inPlace = (address: string, place: TextPlace) => (place === 'cell' ? address.replace(/\|/g, '\\|') : address);

function linkText(inner: string, pieces: Piece[], open: readonly Mark[], mark: Mark, place: TextPlace): string {
  const href = safeHref(String(mark.attrs.href ?? ''));
  if (!href) return inner;
  const plain = plainText(pieces, [...open, mark]);
  // An address shown as itself is written as one, as people do; not with a `|` in a table cell, which would end it.
  const bare = plain && /^https?:\/\/[^\s<>]+$/i.test(plain) && safeHref(plain) === href;
  if (bare && !(place === 'cell' && plain.includes('|'))) return `<${plain}>`;
  return `[${inner}](${inPlace(destination(href), place)})`;
}

const delimiter = (name: string, style: Style) =>
  name === 'bold' ? style.strong : name === 'italic' ? style.em : name === 'strike' ? '~~' : '';

/** A mark around its content, inside those `open`. Spaces and line ends at either end go outside it: `** bold**` wouldn't be bold. */
function wrap(mark: Mark, inner: string, pieces: Piece[], open: readonly Mark[], ctx: Ctx): string {
  const { style } = ctx;
  const lead = /^[ \t\n]*/.exec(inner)?.[0] ?? '';
  const trail = inner.length > lead.length ? (/[ \t\n]*$/.exec(inner)?.[0] ?? '') : '';
  const core = inner.slice(lead.length, inner.length - trail.length);
  if (!core) return inner;
  if (mark.type.name === 'link') return lead + linkText(core, pieces, open, mark, ctx.place) + trail;
  const d = delimiter(mark.type.name, style);
  return `${lead}${d}${core}${d}${trail}`;
}

/** Two pieces of Markdown one after the other. A `!` before a link's `[` would make it an image, so it's escaped. */
export function join(before: string, after: string): string {
  if (!after.startsWith('[') || !before.endsWith('!')) return before + after;
  const slashes = /\\*!$/.exec(before)?.[0].length ?? 1;
  return slashes % 2 === 1 ? `${before.slice(0, -1)}\\!${after}` : before + after;
}

/** Whether what's written so far ends where a line starts: nothing yet (at a line's start), or a line end. */
const endsLine = (out: string, lineStart: boolean) => (lineStart && /^[ \t\n]*$/.test(out)) || /\n[ \t]*$/.test(out);

/**
 * Something written at a line's start. Spaces there would be read as indentation (four make code), so they go; what
 * was escaped for a line's start already was.
 */
const atLineStart = (text: string) => text.replace(/^[ \t\n]+/, '');

/**
 * What's written after a reference of one part, with a character that would carry it on escaped: `[ref](x)` is a link,
 * and `[ref]: x` where a block starts defines it.
 */
function afterShort(out: string, before: Piece | undefined, text: string, blockStart: boolean): string {
  if (!before || !isPiece(before.node) || !isShort(before.node) || !out.endsWith(pieceText(before.node))) return text;
  const defines = blockStart && text.startsWith(':') && out === pieceText(before.node);
  return defines || text.startsWith('(') ? `\\${text}` : text;
}

function render(pieces: Piece[], open: readonly Mark[], lineStart: boolean, ctx: Ctx): string {
  let out = '';
  let i = 0;
  while (i < pieces.length) {
    const atStart = endsLine(out, lineStart);
    const next = nextMark(pieces, i, open, ctx.style);
    const before = pieces[i - 1];
    let text: string;
    if (next) {
      const run = pieces.slice(i, i + next.length);
      text = wrap(next.mark, render(run, [...open, next.mark], false, ctx), run, open, ctx);
      i += next.length;
    } else {
      text = leaf(pieces[i] as Piece, atStart, ctx);
      i++;
    }
    out = join(out, atStart ? atLineStart(text) : afterShort(out, before, text, lineStart && ctx.place === 'flow'));
  }
  return out;
}

const isBreak = (piece: Piece | undefined) =>
  !!piece &&
  (piece.node.type.name === 'hardBreak' || (piece.node.isText && !/[^ \t\n]/.test(writable(piece.node.text ?? ''))));

/** The pieces without line breaks (and spaces) at either end: a paragraph can't start or end with one. */
function trimmed(pieces: Piece[]): Piece[] {
  let from = 0;
  let to = pieces.length;
  while (from < to && isBreak(pieces[from])) from++;
  while (to > from && isBreak(pieces[to - 1])) to--;
  return pieces.slice(from, to);
}

/**
 * Line ends as Markdown keeps them: one at a time (a blank line would end the paragraph) and with no spaces either
 * side (two before one would make it a hard break, four after it code).
 */
const lineEnds = (md: string) => md.replace(/[ \t]*\n[ \t\n]*/g, '\n').replace(/[ \t\n]+$/, '');

/** Emphasis, which `loose` leaves off punctuation. */
const EMPHASIS = ['bold', 'italic', 'strike'];
export const PUNCTUATION = /^[\p{P}\p{S}]$/u;

/** What emphasis can't open after or close before when the other side of it is punctuation: neither that nor a space. */
const isLetter = (c: string) => !/^[\s\p{P}\p{S}]$/u.test(c);

/** The character at a piece's start or end as emphasis beside it finds it; code, an image and the like are punctuation. */
function edge({ node }: Piece, at: 0 | -1): string {
  if (!node.isText || node.marks.some((m) => m.type.name === 'code')) return '`';
  return [...writable(node.text ?? '')].at(at) ?? ' ';
}

const emphasis = (piece: Piece) => piece.marks.map((m) => m.type.name).filter((name) => EMPHASIS.includes(name));

/** Whether `other` is in all the emphasis `mine` is in and more, so only a delimiter is between the two. */
const isOutside = (mine: Piece, other: Piece) => {
  const within = emphasis(other);
  return emphasis(mine).length < within.length && emphasis(mine).every((name) => within.includes(name));
};

/** Whether a letter of `mine` is up against emphasis that has punctuation at that end: `**` neither opens nor closes there. */
const needsCode = (letter: string, inside: string, mine: Piece, other: Piece) =>
  isOutside(mine, other) && isLetter(letter) && !isLetter(inside) && /\S/.test(inside);

/** The pieces with the letters that keep emphasis beside them from opening or closing marked to be coded. */
const withCodes = (pieces: Piece[]): Piece[] =>
  pieces.map((piece, i) => {
    const before = pieces[i - 1];
    const after = pieces[i + 1];
    const first = !!before && needsCode(edge(piece, 0), edge(before, -1), piece, before);
    const last = !!after && needsCode(edge(piece, -1), edge(after, 0), piece, after);
    return first || last ? { ...piece, coded: { first, last } } : piece;
  });

/** A piece of text as pieces whose punctuation at either end has no emphasis. */
function loosened(piece: Piece): Piece[] {
  const { node } = piece;
  const text = node.text ?? '';
  if (!node.isText || !piece.marks.some((m) => EMPHASIS.includes(m.type.name))) return [piece];
  const lead = /^[\p{P}\p{S}]*/u.exec(text)?.[0].length ?? 0;
  const trail = text.length - lead - (/[\p{P}\p{S}]*$/u.exec(text.slice(lead))?.[0].length ?? 0);
  const plain = node.marks.filter((m) => !EMPHASIS.includes(m.type.name));
  const part = (from: number, to: number, marks: readonly Mark[]): Piece[] =>
    from < to
      ? [
          {
            node: node.type.schema.text(text.slice(from, to), marks),
            marks: marks.filter((m) => ORDER.includes(m.type.name)),
          },
        ]
      : [];
  return [...part(0, lead, plain), ...part(lead, lead + trail, node.marks), ...part(lead + trail, text.length, plain)];
}

/**
 * A line break inside the formatting either side of it, whatever marks it has itself: they don't show, and the file
 * doesn't keep them, so a break is written the same whether it was typed in bold or read back plain.
 */
function breakInRun(piece: Piece, i: number, pieces: Piece[]): Piece {
  if (piece.node.type.name !== 'hardBreak') return piece;
  const before = pieces[i - 1]?.marks ?? [];
  const after = pieces[i + 1]?.marks ?? [];
  return { node: piece.node, marks: before.filter((m) => m.isInSet(after)) };
}

/** A block's inline content as Markdown. `place`: a heading or a table cell is one line. */
export function inlineMarkdown(block: PmNode, place: TextPlace = 'flow', style: Style = STYLE): string {
  let pieces: Piece[] = [];
  block.forEach((node) => {
    // Text of nothing but what's never written is nothing, so a line break either side of it is at the end or doubled.
    if (!node.isText || writable(node.text ?? '')) pieces.push({ node, marks: wrappers(node) });
  });
  pieces = pieces.map(breakInRun);
  if (style.loose) pieces = pieces.flatMap(loosened);
  if (style.coded) pieces = withCodes(pieces);
  return lineEnds(render(trimmed(pieces), [], true, { place, style }));
}
