// Pieces of a line kept as written (`pieces.ts`) where Markdown can't hold them as they are. A `|` in one ends a table
// cell, and there's no writing it there that reads back as the same piece: moved or joined into a cell, it becomes text.
// And a reference of one part, `[ref]`, right before something written with a `[` would be read together with it
// (`[ref][other]`): a space goes between them.

import type { Mark, Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { type MdInline, parseForEditor, safeHref } from '../../shared/markdown.ts';
import { linkedAddresses } from './escape.ts';
import { applyFixes, type Replace } from './fixes.ts';
import { asText, holds, isPiece, isShort, pieceText, standIns } from './pieces.ts';

/** A `|` with no backslash before it. */
const BARE_PIPE = /(^|[^\\])(\\\\)*\|/;

const endsCell = (node: PmNode, cell: boolean) => cell && isPiece(node) && BARE_PIPE.test(pieceText(node));

/** A piece as text where it is, with its marks. */
export const textFix = (piece: PmNode, from: number, why: 'html' | 'piece'): Replace => ({
  from,
  to: from + 1,
  node: asText(piece).mark(piece.marks),
  [why]: true,
});

const linkOf = (node: PmNode): Mark | undefined => node.marks.find((m) => m.type.name === 'link');
const EMPHASIS = ['bold', 'italic', 'strike'];
const emphasisOf = (node: PmNode) => EMPHASIS.filter((name) => node.marks.some((m) => m.type.name === name)).join();

/** An address shown as itself, which is written `<https://…>`. */
const isBareLink = (node: PmNode, link: Mark) =>
  /^https?:/i.test(node.text ?? '') && safeHref(node.text ?? '') === link.attrs.href;

/** What a link is written like, as far as what comes before it can tell. */
const ANY_LINK = '[z](https://e.com/)';

/** Whether a text starts with a `www.` address, which is written `[www.…](http://www.…)`. */
function startsWww(node: PmNode): boolean {
  if (!node.isText || node.marks.some((m) => m.type.name === 'code')) return false;
  const [first] = linkedAddresses(node.text ?? '');
  return first?.index === 0 && /^www\./i.test(first.address);
}

/** The Markdown `next` starts with, if that's a `[` written right after `piece`; else null. */
function bracketAfter(piece: PmNode, next: PmNode): string | null {
  // Where the formatting changes its marks are between them, and after a link its address is.
  if (emphasisOf(piece) !== emphasisOf(next)) return null;
  const [mine, theirs] = [linkOf(piece), linkOf(next)];
  if (mine && !(theirs && mine.eq(theirs))) return null;
  if (theirs && !mine) return isBareLink(next, theirs) ? null : ANY_LINK;
  if (isPiece(next)) return pieceText(next).startsWith('[') ? pieceText(next) : null;
  return !mine && startsWww(next) ? ANY_LINK : null;
}

const known = new Map<string, boolean>();
const KNOWN = 1000;

const isRead = (node: MdInline | undefined, md: string) => node?.t === 'piece' && node.md === md;

/** Whether the piece is still read as itself with `after`, a piece or a link, written right after it. */
function readsApart(piece: PmNode, next: PmNode, after: string): boolean {
  const text = `${standIns(piece, next)}z ${pieceText(piece)}${after}`;
  let apart = known.get(text);
  if (apart === undefined) {
    const [line] = parseForEditor(text);
    const [, one, other] = line?.t === 'paragraph' ? line.children : [];
    apart = isRead(one, pieceText(piece)) && (after === ANY_LINK ? other?.t === 'link' : isRead(other, after));
    if (known.size >= KNOWN) known.clear();
    known.set(text, apart);
  }
  return apart;
}

/** The space between a reference and what would be read with it, if it needs one. */
function spaceAfter(piece: PmNode, next: PmNode | null, at: number): Replace | null {
  const after = next && isShort(piece) ? bracketAfter(piece, next) : null;
  if (!next || after === null || readsApart(piece, next, after)) return null;
  const marks = piece.marks.filter((m) => m.isInSet(next.marks));
  return { from: at, to: at, node: piece.type.schema.text(' ', marks), apart: true };
}

/** What a line of text needs changed for its pieces to be held in it, in order. */
function lineFixes(line: PmNode, start: number, cell: boolean): Replace[] {
  const fixes: Replace[] = [];
  line.forEach((child, offset, i) => {
    if (!isPiece(child)) return;
    const at = start + offset;
    if (endsCell(child, cell)) {
      fixes.push(textFix(child, at, child.attrs.kind === 'html' ? 'html' : 'piece'));
      return;
    }
    const next = line.maybeChild(i + 1);
    const space = next && !endsCell(next, cell) ? spaceAfter(child, next, at + 1) : null;
    if (space) fixes.push(space);
  });
  return fixes;
}

/** The block with its pieces as Markdown can hold them, and the fixes that do it, from the last back. */
export function fitPieces(node: PmNode): { node: PmNode; fixes: Replace[] } {
  if (!holds(node, isPiece)) return { node, fixes: [] };
  // The block sits at 0 in a document of its own, which is where a fix's places are counted from.
  const doc = node.type.schema.node('doc', null, [node]);
  const fixes: Replace[] = [];
  doc.descendants((child, pos, parent) => {
    if (!child.isTextblock) return true;
    fixes.push(...lineFixes(child, pos + 1, !!parent?.type.spec.tableRole));
    return false;
  });
  fixes.reverse();
  return fixes.length
    ? { node: applyFixes(new Transform(doc), fixes).doc.firstChild as PmNode, fixes }
    : { node, fixes };
}
