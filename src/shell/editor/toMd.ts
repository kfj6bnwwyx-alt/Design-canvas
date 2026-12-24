// The rich editor's blocks as Markdown (GFM), in one way of writing each: `-` bullets, `1.` numbers, `#` headings,
// fenced code, `---` rules. Only blocks the person changed are written this way; the rest keep their own text
// (`sourceDoc.ts`).

import type { Node as PmNode } from '@tiptap/pm/model';
import { writable } from './escape.ts';
import { alignOf } from './extensions.ts';
import { inlineMarkdown, STYLE, type Style } from './inline.ts';
import { isBlank } from './meaning.ts';
import { isHtmlBlock, pieceText } from './pieces.ts';

/** A list's marker character, and the one to use instead when the list next to it has it (they'd join into one). */
const BULLETS = ['-', '*', '+'];
const DELIMITERS = ['.', ')'];

/** The marker a list written as `text` starts with: a bullet, or an ordered list's `.` or `)`. */
export function listMarker(text: string | null): string | null {
  if (!text) return null;
  const bullet = /^ {0,3}([-*+])(?:[ \t]|$)/.exec(text);
  if (bullet) return bullet[1] ?? null;
  return /^ {0,3}\d{1,9}([.)])(?:[ \t]|$)/.exec(text)?.[1] ?? null;
}

/** Neighbours: what's written just before and after, so a list never runs into the one beside it. */
export interface Around {
  before: string | null;
  after: string | null;
  /** How emphasis is written. */
  style?: Style;
  /** A list's items with a blank line between them, as the list was written when it's written again unchanged. */
  spread?: boolean;
}

const styleOf = (around: Around): Style => around.style ?? STYLE;

const pick = (choices: string[], around: Around) => {
  const taken = new Set([listMarker(around.before), listMarker(around.after)]);
  return choices.find((c) => !taken.has(c)) ?? choices[0] ?? '-';
};

/** The largest number a list can start at. */
const MAX_START = 999_999_999;

const indent = (text: string, by: string, first: string): string =>
  text
    .split('\n')
    .map((line, i) => (i === 0 ? first + line : line ? by + line : line))
    .join('\n');

/** What an item's text starts on: its marker's line for a paragraph, else the line after, the marker standing alone. */
function startsOnMarker(item: PmNode, first: PmNode | undefined): boolean {
  if (!first || first.type.name === 'paragraph') return true;
  // Raw HTML can be on the marker's line, but not after a checkbox, where it would be part of a line of text.
  return isHtmlBlock(first) && item.type.name === 'listItem';
}

/** An item's blocks: tight, except where a block needs a blank line before it. */
function itemBody(item: PmNode, style: Style): string {
  const blocks: { text: string; node: PmNode }[] = [];
  item.forEach((node) => {
    const text = blockMarkdown(node, { before: blocks.at(-1)?.text ?? null, after: null, style });
    // A blank block (`isBlank`) is written as nothing.
    if (text) blocks.push({ text, node });
  });
  let out = '';
  blocks.forEach(({ text }, i) => {
    const prev = blocks[i - 1]?.node;
    // Raw HTML takes in the lines after it up to a blank one.
    const tight = interrupts(text) && !(prev && isHtmlBlock(prev));
    out += i === 0 ? text : (tight ? '\n' : '\n\n') + text;
  });
  return startsOnMarker(item, blocks[0]?.node) ? out : `\n${out}`;
}

/**
 * Whether Markdown written for a block is a list that can follow a paragraph on the next line, so an item can be
 * tight: a bullet, or a number list from 1, with text after the marker. Any other list would be the paragraph's text.
 */
const interrupts = (text: string) => /^([-+*]|1[.)]) +\S/.test(text);

function listMarkdown(list: PmNode, around: Around): string {
  const name = list.type.name;
  const start = Number(list.attrs.start ?? 1);
  const marker = pick(name === 'orderedList' ? DELIMITERS : BULLETS, around);
  const items: string[] = [];
  let i = 0;
  list.forEach((item) => {
    // An item with nothing in it is written as nothing (`isBlank`).
    if (isBlank(item)) return;
    const task = item.type.name === 'taskItem' ? (item.attrs.checked ? '[x] ' : '[ ] ') : '';
    // A number is nine digits at most: past that, the item would be a paragraph.
    const head = name === 'orderedList' ? `${Math.min(start + i, MAX_START)}${marker} ` : `${marker} `;
    const body = itemBody(item, styleOf(around));
    // A task's checkbox needs text after it on its line: a space, written so it isn't dropped, when the rest is below.
    // A blank line after it, so what's below can't take that line as its own (`---` would make it a heading).
    const content = task && body.startsWith('\n') ? `${task}&#32;\n${body}` : task + body;
    // A marker with nothing after it on its line is written without the space.
    const first = content === '' || content.startsWith('\n') ? head.trimEnd() : head;
    items.push(indent(content, ' '.repeat(head.length), first).replace(/[ \t]+$/, ''));
    i++;
  });
  return items.join(around.spread ? '\n\n' : '\n');
}

/** A code block's fence: backticks, or tildes when the language has a backtick (which a backtick fence can't hold). */
function fenceFor(text: string, lang: string): string {
  const char = lang.includes('`') ? '~' : '`';
  const runs = text.match(char === '`' ? /^ {0,3}`{3,}/gm : /^ {0,3}~{3,}/gm) ?? [];
  const longest = Math.max(0, ...runs.map((f) => f.trim().length));
  return char.repeat(Math.max(3, longest + 1));
}

function codeMarkdown(node: PmNode): string {
  const text = writable(node.textContent);
  // A backslash or an ampersand in the language would be read as an escape or an entity.
  const lang = String(node.attrs.language ?? '').replace(/[\\&]/g, (c) => `\\${c}`);
  const fence = fenceFor(text, lang);
  return `${fence}${lang}\n${text}${text ? '\n' : ''}${fence}`;
}

const quote = (text: string) =>
  // A quote of nothing but blank blocks is nothing.
  !text
    ? ''
    : text
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');

const DELIMITER_ROW: Record<string, string> = { left: ':--', right: '--:', center: ':-:' };

function tableMarkdown(table: PmNode, style: Style): string {
  const rows: string[][] = [];
  const aligns: string[] = [];
  table.forEach((row, _, r) => {
    const cells: string[] = [];
    row.forEach((cell) => {
      const parts: string[] = [];
      cell.forEach((block) => {
        parts.push(block.isTextblock ? inlineMarkdown(block, 'cell', style) : block.textContent.replace(/\|/g, '\\|'));
      });
      cells.push(parts.filter(Boolean).join(' ') || ' ');
      if (r === 0) aligns.push(DELIMITER_ROW[alignOf(cell.attrs.align) ?? ''] ?? '---');
    });
    rows.push(cells);
  });
  const width = aligns.length;
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? ' ').join(' | ')} |`;
  const [head = [], ...body] = rows;
  return [line(head), line(aligns), ...body.map(line)].join('\n');
}

/** Blocks inside a container, separated by blank lines. */
export function blocksMarkdown(parent: PmNode, style: Style = STYLE): string {
  const out: string[] = [];
  parent.forEach((child) => {
    const text = blockMarkdown(child, { before: out.at(-1) ?? null, after: null, style });
    // A blank block (`isBlank`) is written as nothing.
    if (text) out.push(text);
  });
  return out.join('\n\n');
}

/** One block as Markdown. An empty paragraph is nothing. */
export function blockMarkdown(node: PmNode, around: Around): string {
  const style = styleOf(around);
  switch (node.type.name) {
    case 'paragraph':
      return inlineMarkdown(node, 'flow', style);
    case 'heading': {
      const text = inlineMarkdown(node, 'heading', style);
      // `#`s at the end after a space (or alone) would be read as a closing sequence and dropped.
      const safe = text.replace(/(^|[ \t])#(#*)$/, '$1\\#$2');
      return `${'#'.repeat(Number(node.attrs.level) || 1)}${safe ? ` ${safe}` : ''}`;
    }
    case 'codeBlock':
      return codeMarkdown(node);
    case 'blockquote':
      return quote(blocksMarkdown(node, style));
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return listMarkdown(node, around);
    case 'horizontalRule':
      return '---';
    case 'table':
      return tableMarkdown(node, style);
    case 'mdHtml':
      return pieceText(node);
    case 'mdKept':
      return node.textContent;
    default:
      return node.textContent;
  }
}
