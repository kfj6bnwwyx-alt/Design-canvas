// Seeded runs over whole documents and ordinary writing: every edit is saved, nothing reads back as anything else,
// and blocks nobody touched stay as they were written.

import { Fragment, type Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { parseMarkdown, parseMarkdownSpans, SEPARATOR } from '../../shared/markdown.ts';
import { anyEnds, cr, crlf, mixedEnds, REFS } from './corpus.ts';
import { applyFixes } from './fixes.ts';
import { strictJson } from './fromMd.ts';
import { readDefined } from './readDefined.ts';
import { editorSchema } from './schema.ts';
import { meaning, readDoc, sourcesOf, writeBlock, writeDocument } from './sourceDoc.ts';

// Thousands of seeded cases, all synchronous: a busy machine can take far longer than any limit by the clock, and
// nothing here is about speed (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const schema = editorSchema();

function seeded(seed: number) {
  let s = seed;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  return { rnd, pick: <T>(a: T[]): T => a[Math.floor(rnd() * a.length)] as T };
}
type Random = ReturnType<typeof seeded>;

const markOf = (name: string) =>
  name === 'link'
    ? schema.marks.link.create({ href: 'https://example.com/x' })
    : (schema.marks[name as 'bold']?.create() ?? schema.marks.bold.create());

// Ordinary writing as people do it: words of several languages, code, addresses, punctuation; marks over whole words
// as a selection makes them, the space between two marked words marked too.
const WORDS = (
  'the price is $5*2* per unit see file_name_v2.txt and my_var snake_case C:\\Users\\a_b\\x.md footnote* note:* ' +
  'a*b*c :-* ;) :) ^_^ ¯\\_(ツ)_/¯ https://en.wikipedia.org/wiki/Foo_(bar) www.example.com/a_b_c x@y.com 日本語 ' +
  '中文テキスト を実行 命令 npm install 😀 "quoted" \'single\' (parens) [brackets] {braces} <tag> a<b a>b & &amp; 50% ' +
  '#1 #hashtag __init__ **kwargs *args 2*3=6 1.5 v1.2.3 e.g. — … « » ¿qué? ¡sí! word, word. word; word: word! word?'
).split(' ');
const TAILS = ['', '', '', ':', '.', ',', '!', '?', ')', '"', '’', '…', '*', '_', 's', 'を'];
const MARKS = ['bold', 'italic', 'strike', 'code', 'link'];
const isCjk = (s: string) => /[\u3000-\u9fff]/.test(s);

function marksOver(r: Random, count: number): string[][] {
  const at: string[][] = Array.from({ length: count }, () => []);
  for (let n = Math.floor(r.rnd() * 3); n > 0; n--) {
    const from = Math.floor(r.rnd() * count);
    const mark = r.pick(MARKS);
    for (let i = from; i < Math.min(count, from + 1 + Math.floor(r.rnd() * 3)); i++) at[i]?.push(mark);
    if (mark === 'bold' && r.rnd() < 0.3) at[from]?.push('italic', 'code');
  }
  return at.map((m) => [...new Set(m)]);
}

function ordinary(r: Random): PmNode {
  const words = Array.from(
    { length: 3 + Math.floor(r.rnd() * 8) },
    () => r.pick(WORDS) + (r.rnd() < 0.25 ? r.pick(TAILS) : ''),
  );
  const marks = marksOver(r, words.length);
  const nodes: PmNode[] = [];
  words.forEach((word, i) => {
    nodes.push(schema.text(word, (marks[i] ?? []).map(markOf)));
    const after = words[i + 1];
    if (after !== undefined && !isCjk(word + after)) {
      const shared = (marks[i] ?? []).filter((m) => (marks[i + 1] ?? []).includes(m));
      nodes.push(schema.text(' ', shared.map(markOf)));
    }
  });
  return schema.node('paragraph', null, nodes);
}

describe('ordinary writing, formatted', () => {
  it('is always written, as what the editor shows', () => {
    const r = seeded(7);
    const counts = { written: 0, dropped: 0, wrong: [] as string[] };
    for (let i = 0; i < 4000; i++) {
      const node = ordinary(r);
      const fresh = writeBlock(node, { before: null, after: null });
      const back = parseMarkdown(fresh.md);
      const json = back.length === 1 && back[0] ? strictJson(back[0]) : null;
      // Exactly what the editor shows, emphasis left off punctuation included.
      if (!json || meaning(schema.nodeFromJSON(json)) !== meaning(fresh.node)) {
        counts.wrong.push(fresh.md);
      }
      counts[fresh.fixes.length ? 'dropped' : 'written']++;
    }
    expect(counts.wrong.slice(0, 5)).toEqual([]);
    // Taken off only where Markdown can't hold it: emphasis off punctuation right before a letter, bold code right
    // before a letter or kana, and the like.
    expect(counts.dropped).toBeLessThan(4000 * 0.05);
  });
});

// Whole documents: blocks of every kind, then deleted, moved, duplicated, inserted, shuffled and edited.
const POOL = [
  'Plain paragraph.',
  'Para with *em* and **strong** and `code`.',
  '# Heading',
  'Setext\n===',
  'Setext two\n---',
  '- a\n- b',
  '* star\n* list',
  '+ plus',
  '1. one\n2. two',
  '1) paren',
  '3. three',
  '- [ ] task\n- [x] done',
  '- [ ] task\n- plain\n- [x] done\n  - sub\n  - [ ] sub task',
  '1. [ ] first\n2. plain\n3. [x] third',
  '* see [a.md](a.md) and [b](../b.md#c)\n* ![i](./i.png "t")\n* [j](javascript:a(1))',
  '| [a](./a) | ![b](b.png) |\n| - | - |\n| **[c](#c)** | [d@e.co](mailto:d@e.co) |',
  '- loose\n\n- list',
  '    indented code',
  '```\nfenced\n```',
  '~~~js\nx\n~~~',
  '```\nunclosed',
  '<div>\nhtml\n</div>',
  '<pre>\nunclosed pre',
  '<!-- comment -->',
  '<!-- unclosed',
  '> quote\n> two',
  '> lazy\ncontinued',
  '---',
  '***',
  '- - -',
  '| a | b |\n| - | - |\n| 1 | 2 |',
  'Line one\nline two',
  'Hard  \nbreak',
  '<span>inline html</span> para',
  '[ref]: https://e.com',
  'Uses [ref] here.',
  'Footnote[^1].',
  '[^1]: the note',
  '\\- escaped',
  '2020. a year',
  '- item\n\n      code in item',
  '> - quoted list',
  '<details>\n<summary>s</summary>\n\nbody\n\n</details>',
  'term\n: def',
  '$$\nmath\n$$',
  '<https://auto.link>',
  '![img](https://e.com/i.png)',
  '- see <kbd>Ctrl</kbd>',
  '- [docs](https://e.com "title")',
  '* a <kbd>K</kbd>\n* b<br>c\n* <i>d</i>',
  'One<br>\n<b>two</b> *<i>three</i>*',
  '| <b>h</b> | <a title="p\\|q">x</a> |\n| - | - |\n| a<br>b | <!-- c --> |',
  '# <small>Small</small> heading',
  '* one[^1]\n* two [text][ref], [ref][] and [ref]\n* ![i][ref] *[ref]*',
  '[ref] starts[^1][^1] and ends [^1]',
  '> see [a](https://e.com "t")[^1]\n>\n> - ![b](https://e.com/b.png \'t\')',
  '| h[^1] | [a\\|b][ref] |\n| - | - |\n| [ref] | [c](https://e.com "p\\|q") |',
  '## [ref]: heading[^1]',
  '- [ ] [ref] task\n- [x] [^1]',
  '- a\n\n  <div>\n    x\n  </div>\n\n  b\n- c',
  '1. <my-tag>x</my-tag>\n2. [ ] t\n\n   <pre>\n   x\n\n   y\n   </pre>\n\n   - in',
  '> <!-- c -->\n>\n> q\n>\n> - l\n>\n>   <hr>',
  '[x] box\n\n[x]: https://e.com/x',
  '> [inner]: https://e.com/i\n\nUses [inner] too',
];
const para = (s: string) => schema.node('paragraph', null, [schema.text(s)]);
const html = (s: string) => schema.node('mdPiece', { md: s });
const item = (s: string) => schema.node('listItem', null, [para(s)]);
const piecesPara = () =>
  schema.node('paragraph', null, [
    schema.node('mdPiece', { md: '[x]', kind: 'short', def: '[x]: x' }),
    schema.text(' y'),
    schema.node('mdPiece', { md: '[c](https://e.com "t")', kind: 'titled' }),
  ]);
const FRESH: (() => PmNode)[] = [
  () => para('fresh para'),
  () => para('- not a list'),
  () => para('1. not a list'),
  () => para('    four spaces'),
  () => para('```'),
  () => para('<div>'),
  () => para('---'),
  () => para('=== under'),
  () => para('> not quote'),
  () => schema.node('bulletList', null, [item('fresh item')]),
  () => schema.node('orderedList', { start: 1 }, [item('fresh one')]),
  () => schema.node('codeBlock', { language: null }, [schema.text('fresh code')]),
  () => schema.node('heading', { level: 2 }, [schema.text('fresh heading')]),
  () => schema.node('blockquote', null, [para('fresh quote')]),
  () => schema.node('horizontalRule'),
  () => schema.node('paragraph', null, [html('<div>'), schema.text('html first')]),
  () => schema.node('paragraph', null, [html('<br>')]),
  () =>
    schema.node(
      'paragraph',
      null,
      [REFS[0], REFS[1]].map((attrs) => schema.node('mdPiece', attrs)),
    ),
  () => schema.node('paragraph', null, [schema.node('mdPiece', REFS[0]), schema.text(': x')]),
  () => schema.node('bulletList', null, [item('a'), schema.node('listItem', null, [piecesPara()])]),
  () =>
    schema.node('bulletList', null, [
      schema.node('listItem', null, [para('a'), schema.node('mdHtml', { md: '<div>\n x\n</div>' }), para('b')]),
      item('c'),
    ]),
  () => schema.node('blockquote', null, [schema.node('mdHtml', { md: '<hr>' })]),
  () => schema.node('paragraph'),
  () => schema.node('paragraph', null, [schema.text('npm', [markOf('bold'), markOf('code')]), schema.text('を実行')]),
];

/** A block in the edited document, and the text it was read from if it's kept. */
interface Item {
  node: PmNode;
  kept: string | null;
}

/** The block with something typed at a place in one of its text blocks, or as it was if it has none. */
function typedIn(r: Random, was: Item): Item {
  const spots: number[] = [];
  const doc = schema.node('doc', null, [was.node]);
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    for (let i = 0; i <= node.content.size; i++) spots.push(pos + 1 + i);
    return false;
  });
  if (!spots.length) return was;
  const tr = new Transform(doc).insert(r.pick(spots), schema.text(r.pick(['X', '(x)', ': ', '[', '!'])));
  return { node: tr.doc.child(0), kept: null };
}

function edit(r: Random, items: Item[]): Item[] {
  const out = items.slice();
  for (let ops = 1 + Math.floor(r.rnd() * 3); ops > 0; ops--) {
    const i = Math.floor(r.rnd() * out.length);
    const op = r.pick(['del', 'move', 'ins', 'dup', 'shuffle', 'edit']);
    if (op === 'del' && out.length > 1) out.splice(i, 1);
    else if (op === 'move') out.splice(Math.floor(r.rnd() * out.length), 0, ...out.splice(i, 1));
    else if (op === 'ins') out.splice(Math.floor(r.rnd() * (out.length + 1)), 0, { node: r.pick(FRESH)(), kept: null });
    else if (op === 'dup') out.splice(i, 0, { ...(out[i] as Item) });
    else if (op === 'shuffle') out.sort(() => r.rnd() - 0.5);
    else if (op === 'edit' && out[i] && out[i].node.type.name !== 'mdKept') out[i] = typedIn(r, out[i]);
  }
  return out;
}

/** Why a written document isn't what was meant, or null. */
function fault(out: string, meant: Item[]): string | null {
  if (!parseMarkdownSpans(out)) return 'its blocks overlap, or it can’t be read';
  const back = readDefined(
    out,
    meant.map((x) => x.node),
  );
  if (!back) return 'not read';
  const blocks = back.sources.map((s, i) => ({ text: s.text, node: back.doc.child(i) }));
  const got = blocks.filter((b) => b.text !== SEPARATOR);
  const want = meant.filter((x) => x.kept !== null || x.node.type.name !== 'paragraph' || x.node.childCount > 0);
  if (got.length !== want.length) return `${got.length} blocks, not ${want.length}`;
  for (const [j, w] of want.entries()) {
    const g = got[j] as (typeof got)[number];
    const same = g.node.type.name !== 'mdKept' && meaning(g.node) === meaning(w.node);
    const closed = w.kept !== null && g.text.startsWith(w.kept) && /^\s*(`{3,}|~{3,}|<)/.test(w.kept);
    if (!same && g.text !== w.kept && !closed)
      return `${JSON.stringify(w.kept ?? w.node.textContent)} became ${JSON.stringify(g.text)}`;
  }
  return null;
}

describe('blocks that read as they do only after the block before them', () => {
  // Each kept block reads as it did only after indented code (a paragraph, a heading), so it's checked after that.
  it.each([
    ['    indented code\n\n3. three\nPara with *em* and **strong** and `code`.\n3. three\n\nSetext\n===', [0, 1, 1, 2]],
    ['    indented code\n\n2020. a year\nSetext\n===\n<span>inline html</span> para\n\n- - -\n', [0, 1, 3, 2]],
    ['    indented code\n\n3. three\n\n\n<!-- unclosed\n\n\n2020. a year\n\n\n- loose\n\n- list\n', [0, 2, 1]],
    // A comment closed on its own line isn't closed again.
    ['<!-- comment -->\n\n    code\n\n3. three\n', [0, 2]],
  ])('%j, reordered, is written', (body, order) => {
    const read = readDoc(body, schema);
    if (!read) throw new Error('not read');
    const items = order.map((i) => ({ node: read.doc.child(i), kept: read.sources[i]?.text ?? null }));
    const doc = read.doc.copy(Fragment.from(items.map((x) => x.node)));
    const written = writeDocument(doc, sourcesOf(read.doc, read));
    expect(fault(written.markdown, items)).toBeNull();
  });
});

type Ends = 'lf' | 'crlf' | 'mixed' | 'cr' | 'any';

/** The text with the line endings of the kind: all LF, CR LF or CR, each one LF or CR LF, or each any of the three. */
function withEnds(md: string, ends: Ends, r: Random): string {
  if (ends === 'crlf') return crlf(md);
  if (ends === 'cr') return cr(md);
  if (ends === 'mixed') return mixedEnds(md, r.rnd);
  return ends === 'any' ? anyEnds(md, r.rnd) : md;
}

/** A fault in the line endings of what's written: with all of one kind in, no other out; no CR alone but where some were. */
function endsFault(out: string, ends: Ends): string | null {
  if (ends === 'cr') return out.includes('\n') ? 'a line ending that is not CR' : null;
  if (ends !== 'any' && /\r(?!\n)/.test(out)) return 'a carriage return alone';
  return ends === 'crlf' && /(?<!\r)\n/.test(out) ? 'a line ending that is not CR LF' : null;
}

/** A document read and edited by `rng`, then written: the edit and its result, or why it can't be. */
interface Edited {
  items: Item[];
  doc: PmNode;
  written: ReturnType<typeof writeDocument>;
}

function editedWith(read: NonNullable<ReturnType<typeof readDoc>>, rng: Random): Edited {
  const sources = sourcesOf(read.doc, read);
  const items = edit(
    rng,
    read.doc.content.content.map((node, i) => ({ node, kept: read.sources[i]?.text ?? null })),
  );
  const doc = read.doc.copy(Fragment.from(items.map((x) => x.node)));
  return { items, doc, written: writeDocument(doc, sources) };
}

/** One document read, checked untouched, edited and written: what's wrong with it, if anything. */
function oneDocument(r: Random, ends: Ends = 'lf'): string | null {
  const blocks = Array.from({ length: 2 + Math.floor(r.rnd() * 5) }, () => r.pick(POOL));
  const plain = `${blocks.map((b, i) => (i ? r.pick(['\n\n', '\n\n', '\n\n\n', '\n']) : '') + b).join('')}\n`;
  const body = withEnds(plain, ends, r);
  const read = readDoc(body, schema);
  // A text the editor doesn't take (too complex) is no fault, unless it takes the same text with LF endings.
  if (!read) return readDoc(plain, schema) ? `not read ${JSON.stringify(body)}` : null;
  if (writeDocument(read.doc, sourcesOf(read.doc, read)).markdown !== body) return `untouched ${JSON.stringify(body)}`;
  // With other endings the same edit is made again on the text with LF ones, to see it written alike.
  const seed = ends === 'lf' ? 0 : Math.floor(r.rnd() * 1e9) + 1;
  let out: Edited;
  try {
    out = editedWith(read, seed ? seeded(seed) : r);
  } catch {
    return `unsaved ${JSON.stringify(body)}`;
  }
  const { items, doc, written } = out;
  // What the editor shows after taking off what couldn't be written.
  const shown = applyFixes(new Transform(doc), written.fixes);
  const meant = items.map((x, i) => ({ ...x, node: shown.doc.child(i) }));
  const why = fault(written.markdown, meant) ?? endsFault(written.markdown, ends) ?? alike(plain, seed, written, ends);
  return why && `${why}\n  body=${JSON.stringify(body)}\n  out=${JSON.stringify(written.markdown)}`;
}

/** Whether the same edit of the text with LF endings is written as this one is, seen with LF ones. Null if so. */
function alike(plain: string, seed: number, written: { markdown: string }, ends: Ends): string | null {
  if (!seed) return null;
  const read = readDoc(plain, schema);
  const lf = read ? editedWith(read, seeded(seed)).written.markdown : null;
  const seen = written.markdown.replace(/\r\n?/g, '\n');
  if (lf !== seen) return `with ${ends} endings it is written otherwise than with LF: ${JSON.stringify(lf)}`;
  return ends === 'crlf' && written.markdown !== (lf ?? '').replace(/\n/g, '\r\n') ? 'not all CR LF' : null;
}

describe('documents with Windows, old Mac or mixed line endings, edited block by block', () => {
  it.each([
    [3, 'crlf'],
    [5, 'mixed'],
    [9, 'mixed'],
    [11, 'cr'],
    [13, 'any'],
  ] as const)('are written as the LF ones are, the untouched blocks as they were (seed %i, %s)', (seed, ends) => {
    const r = seeded(seed + 40);
    const faults: string[] = [];
    for (let k = 0; k < 2000; k++) {
      const why = oneDocument(r, ends);
      if (why) faults.push(why);
    }
    expect(faults.slice(0, 5)).toEqual([]);
  });
});

describe('documents edited block by block', () => {
  it.each([3, 5, 9])(
    'are always written, each block as it was or as what the editor shows, none run together (seed %i)',
    (seed) => {
      const r = seeded(seed);
      const faults: string[] = [];
      for (let k = 0; k < 2000; k++) {
        const why = oneDocument(r);
        if (why) faults.push(why);
      }
      // Unsaved ones, those that throw, are faults too.
      expect(faults.slice(0, 5)).toEqual([]);
    },
  );
});
