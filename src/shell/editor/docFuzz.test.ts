// Seeded runs over whole documents and ordinary writing: every edit is saved, nothing reads back as anything else,
// and blocks nobody touched stay as they were written.

import { Fragment, type Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it, vi } from 'vitest';
import { parseMarkdown, parseMarkdownSpans, SEPARATOR } from '../../shared/markdown.ts';
import { applyFixes } from './fixes.ts';
import { strictJson } from './fromMd.ts';
import { editorSchema } from './schema.ts';
import { meaning, readDoc, sourcesOf, writeBlock, writeDocument } from './sourceDoc.ts';

// Thousands of seeded cases: a busy machine can take far longer than the default 5 s by the clock to run them, and
// nothing here is about speed, so the timeout is only a backstop.
vi.setConfig({ testTimeout: 180_000 });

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
];
const para = (s: string) => schema.node('paragraph', null, [schema.text(s)]);
const item = (s: string) => schema.node('listItem', null, [para(s)]);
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
  () => schema.node('paragraph'),
  () => schema.node('paragraph', null, [schema.text('npm', [markOf('bold'), markOf('code')]), schema.text('を実行')]),
];

/** A block in the edited document, and the text it was read from if it's kept. */
interface Item {
  node: PmNode;
  kept: string | null;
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
    else if (op === 'edit' && out[i]?.node.isTextblock && out[i]?.node.type.name !== 'mdKept') {
      const node = out[i].node;
      out[i] = { node: node.copy(node.content.append(Fragment.from(schema.text('X')))), kept: null };
    }
  }
  return out;
}

/** Why a written document isn't what was meant, or null. */
function fault(out: string, meant: Item[]): string | null {
  if (!parseMarkdownSpans(out)) return 'its blocks overlap, or it can’t be read';
  const back = readDoc(out, schema);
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

/** One document read, checked untouched, edited and written: what's wrong with it, if anything. */
function oneDocument(r: Random): string | null {
  const blocks = Array.from({ length: 2 + Math.floor(r.rnd() * 5) }, () => r.pick(POOL));
  const body = `${blocks.map((b, i) => (i ? r.pick(['\n\n', '\n\n', '\n\n\n', '\n']) : '') + b).join('')}\n`;
  const read = readDoc(body, schema);
  if (!read) return null;
  const sources = sourcesOf(read.doc, read);
  if (writeDocument(read.doc, sources).markdown !== body) return `untouched ${JSON.stringify(body)}`;
  const items = edit(
    r,
    read.doc.content.content.map((node, i) => ({ node, kept: read.sources[i]?.text ?? null })),
  );
  const doc = read.doc.copy(Fragment.from(items.map((x) => x.node)));
  let written: ReturnType<typeof writeDocument>;
  try {
    written = writeDocument(doc, sources);
  } catch {
    return `unsaved ${JSON.stringify(body)} ${JSON.stringify(items.map((x) => x.kept ?? x.node.toString()))}`;
  }
  // What the editor shows after taking off what couldn't be written.
  const shown = applyFixes(new Transform(doc), written.fixes);
  const meant = items.map((x, i) => ({ ...x, node: shown.doc.child(i) }));
  const why = fault(written.markdown, meant);
  return why && `${why}\n  body=${JSON.stringify(body)}\n  out=${JSON.stringify(written.markdown)}`;
}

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
    // Seeded runs of thousands: slow beside the rest of the suite.
    60_000,
  );
});
