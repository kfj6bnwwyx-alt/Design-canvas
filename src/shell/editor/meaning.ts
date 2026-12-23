// What a block says, for telling whether the Markdown written for it reads back as the same thing (`fresh.ts`).

import type { Mark, Node as PmNode } from '@tiptap/pm/model';
import { safeHref } from '../../shared/markdown.ts';
import { writable } from './escape.ts';
import { PUNCTUATION } from './inline.ts';

/**
 * What a block says, for telling whether its Markdown reads back as written: its structure and each character with
 * its marks. What Markdown can't keep, and doesn't show, doesn't count: marks on spaces, spaces and line breaks at a
 * text block's ends or around a line break, a run of line ends (one is the same), a line break in a heading or a table
 * cell (one line each, where it's a space), and a body cell's alignment (its column's). Nor does a link that only says
 * its own address: a bare address is a link in GFM however it's written. Nor does a blank block inside another
 * (`isBlank`), which is written as nothing.
 */
export function meaning(node: PmNode, loose = false): string {
  const parts: string[] = [];
  const visit = (child: PmNode, parent: PmNode | null) => {
    if (isBlank(child)) return false;
    parts.push(`<${nameOf(child)} ${JSON.stringify(attrsOf(child))}>`);
    if (!child.isTextblock) return true;
    parts.push(textMeaning(child, isOneLine(child, parent), loose));
    return false;
  };
  if (node.isTextblock) parts.push(textMeaning(node, isOneLine(node, null), loose));
  else node.descendants((child, _, parent) => visit(child, parent));
  return `${nameOf(node)}${JSON.stringify(attrsOf(node))}${parts.join('')}`;
}

/** Text that's only spaces and line breaks: a paragraph of it is written as nothing. */
const isBlankText = (node: PmNode) =>
  node.content.content.every(
    (c) => c.type.name === 'hardBreak' || (c.isText && /^[ \t\n]*$/.test(writable(c.text ?? ''))),
  );

/**
 * A block written as nothing, and kept in the editor to be typed in: a paragraph of spaces and line breaks, and a
 * quote, list or item of only such blocks. Markdown has no sure way to write one: an empty item (`-`) can't follow a
 * paragraph and alone is read as something else, and `- [ ]` alone isn't a task.
 */
export function isBlank(node: PmNode): boolean {
  if (node.type.name === 'paragraph') return isBlankText(node);
  if (!CONTAINERS.includes(node.type.name)) return false;
  return node.content.content.every(isBlank);
}

/** A list of bullets is one whether or not it could hold tasks: which of its items are tasks is theirs to say. */
const nameOf = (node: PmNode) => (node.type.name === 'taskList' ? 'bulletList' : node.type.name);

const CONTAINERS = ['blockquote', 'bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem'];

/**
 * A node's attributes that Markdown keeps: a body cell's alignment is its column's, set in the head, and a code block
 * with an empty language has none.
 */
function attrsOf(node: PmNode): Record<string, unknown> {
  if (node.type.name === 'codeBlock') return { ...node.attrs, language: node.attrs.language || null };
  if (node.type.name !== 'tableCell') return node.attrs;
  const { align: _, ...rest } = node.attrs;
  return rest;
}

const isOneLine = (block: PmNode, parent: PmNode | null) =>
  block.type.name === 'heading' || !!parent?.type.spec.tableRole;

/** A link whose text is its own address, as GFM makes of a bare one. */
function isBareAddress(href: string, text: string): boolean {
  if (!href) return false;
  if (href === `mailto:${text}`) return true;
  return [text, `http://${text}`].some((t) => /^(https?:\/\/|www\.)/i.test(text) && safeHref(t) === href);
}

/** The address of each inline child's link, if it's a link that only says its own address. */
function bareLinks(block: PmNode): (Mark | null)[] {
  const links: (Mark | null)[] = [];
  const children: PmNode[] = [];
  block.forEach((child) => {
    children.push(child);
  });
  let i = 0;
  while (i < children.length) {
    const link = children[i]?.marks.find((m) => m.type.name === 'link') ?? null;
    let j = i;
    let text = '';
    while (j < children.length && link && link.isInSet(children[j]?.marks ?? []))
      text += children[j++]?.text ?? '\ufffc';
    const bare = link && isBareAddress(String(link.attrs.href ?? ''), text) ? link : null;
    for (let k = i; k < Math.max(j, i + 1); k++) links.push(bare);
    i = Math.max(j, i + 1);
  }
  return links;
}

const SPACE = ' ';
const LINE = '\n';
const BREAK = '\u23ce';

/** A text block's characters with their marks, as tokens, before what doesn't count is taken out. */
function tokens(block: PmNode, oneLine: boolean, loose: boolean): string[] {
  const out: string[] = [];
  const bare = bareLinks(block);
  block.forEach((inline, _, i) => {
    const kept = inline.marks.filter((m) => m !== bare[i]);
    const marks = markKey(kept);
    if (inline.type.name === 'hardBreak') out.push(oneLine ? SPACE : BREAK);
    else if (!inline.isText) out.push(`<${inline.type.name} ${JSON.stringify(inline.attrs)} ${marks}>`);
    else {
      const code = kept.some((m) => m.type.name === 'code');
      const plain = markKey(kept.filter((m) => !EMPHASIS.has(m.type.name)));
      out.push(...textTokens(inline.text ?? '', marks, plain, oneLine || code, loose));
    }
  });
  return out;
}

const EMPHASIS = new Set(['bold', 'italic', 'strike']);

/** Marks as text: a link by its address as it's written, normalised (`safeHref`). */
const markKey = (marks: readonly Mark[]): string =>
  marks
    .map((m) =>
      m.attrs.href == null ? m.type.name : `${m.type.name}${safeHref(String(m.attrs.href)) ?? m.attrs.href}`,
    )
    .join('+');

/** Loose: punctuation's emphasis doesn't count (see `Style.loose`), so it has the `plain` marks. */
function textTokens(text: string, marks: string, plain: string, oneLine: boolean, loose: boolean): string[] {
  return [...writable(text)].map((c) => {
    if (c === '\n') return oneLine ? SPACE : LINE;
    if (c === ' ' || c === '\t') return SPACE;
    return `${c}${loose && PUNCTUATION.test(c) ? plain : marks}`;
  });
}

const isGap = (t: string | undefined) => t === SPACE || t === LINE;

/** Runs of spaces and line ends as one (a line end if there's one in it), none at all next to a break. */
function collapseGaps(all: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < all.length; ) {
    const t = all[i] as string;
    if (!isGap(t)) {
      out.push(t);
      i++;
      continue;
    }
    let j = i;
    while (isGap(all[j])) j++;
    const run = all.slice(i, j);
    if (out.at(-1) !== BREAK && all[j] !== BREAK) out.push(...(run.includes(LINE) ? [LINE] : run));
    i = j;
  }
  return out;
}

/** A text block's characters with their marks, without what Markdown can't keep (see `meaning`). */
function textMeaning(block: PmNode, oneLine: boolean, loose: boolean): string {
  // Code is kept as it is, every space and blank line.
  if (block.type.spec.code) return JSON.stringify(writable(block.textContent));
  const out = collapseGaps(tokens(block, oneLine, loose));
  while (out[0] === BREAK || isGap(out[0])) out.shift();
  while (out.at(-1) === BREAK || isGap(out.at(-1))) out.pop();
  return out.join('|');
}
