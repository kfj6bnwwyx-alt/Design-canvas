import type { Mark, Node as PmNode } from '@tiptap/pm/model';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { join } from './inline.ts';
import { editorSchema } from './schema.ts';
import { freshMarkdown, meaning, readDoc } from './sourceDoc.ts';
import { blockMarkdown, blocksMarkdown, listMarker } from './toMd.ts';

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const schema = editorSchema();
const NONE = { before: null, after: null };

function docOf(md: string): PmNode {
  const r = readDoc(md, schema);
  if (!r) throw new Error('not read');
  return r.doc;
}
/** The Markdown as the editor writes it afresh. */
const written = (md: string) => blocksMarkdown(docOf(md));

describe('blocks as the editor writes them', () => {
  it.each([
    ['* star\n* bullets', '- star\n- bullets'],
    ['+ plus', '- plus'],
    ['1) one\n2) two', '1. one\n2. two'],
    ['3. three\n4. four', '3. three\n4. four'],
    ['Title\n=====', '# Title'],
    ['Sub\n---', '## Sub'],
    ['## Closed ##', '## Closed'],
    ['__bold__ and _italic_', '**bold** and *italic*'],
    ['~~~\ncode\n~~~', '```\ncode\n```'],
    ['    indented', '```\nindented\n```'],
    ['***', '---'],
    ['- [ ] a\n- [x] b', '- [ ] a\n- [x] b'],
    ['> a\n> b', '> a\n> b'],
    ['- a\n  - b\n- c', '- a\n  - b\n- c'],
    ['1. a\n\n   para\n2. b', '1. a\n\n   para\n2. b'],
    ['line  \nbreak', 'line\\\nbreak'],
    ['<https://example.com/x>', '<https://example.com/x>'],
    ['[t](https://example.com/a_(b))', '[t](<https://example.com/a_(b)>)'],
    ['![alt [x]](https://example.com/i.png)', '![alt \\[x\\]](https://example.com/i.png)'],
    ['| a | b |\n|:-|-:|\n| 1 | 2 |', '| a | b |\n| :-- | --: |\n| 1 | 2 |'],
    ['``code ` tick``', '``code ` tick``'],
    // A longer fence than needed (that line can't close one), which is harmless.
    ['```\n```inside\n```', '````\n```inside\n````'],
  ])('%j → %j', (md, out) => {
    expect(written(md)).toBe(out);
  });

  it('fences code that holds a fence with a longer one', () => {
    const code = schema.node('codeBlock', { language: 'md' }, schema.text('```\nx\n```'));
    expect(blockMarkdown(code, NONE)).toBe('````md\n```\nx\n```\n````');
  });

  it('escapes a heading’s closing hashes', () => {
    const heading = schema.node('heading', { level: 2 }, schema.text('Issue #'));
    expect(blockMarkdown(heading, NONE)).toBe('## Issue \\#');
  });

  it('writes a list with a marker its neighbours don’t have', () => {
    const list = docOf('- a').child(0);
    expect(listMarker(blockMarkdown(list, { before: '- x', after: null }))).toBe('*');
    expect(listMarker(blockMarkdown(list, { before: '- x', after: '* y' }))).toBe('+');
    const ordered = docOf('1. a').child(0);
    expect(listMarker(blockMarkdown(ordered, { before: '1. x', after: null }))).toBe(')');
  });

  it('writes an item whose first paragraph is empty with its marker alone', () => {
    const item = schema.node('listItem', null, [
      schema.node('paragraph'),
      schema.node('codeBlock', null, schema.text('x')),
    ]);
    const md = blockMarkdown(schema.node('bulletList', null, [item]), NONE);
    expect(md).toBe('-\n  ```\n  x\n  ```');
    expect(docOf(md).child(0).toJSON()).toEqual(schema.node('bulletList', null, [item]).toJSON());
  });

  it('pads a table cell, joins a cell’s paragraphs and escapes pipes', () => {
    const cell = (type: string, ...texts: string[]) =>
      schema.node(
        type,
        null,
        texts.map((t) => schema.node('paragraph', null, t ? schema.text(t) : [])),
      );
    const table = schema.node('table', null, [
      schema.node('tableRow', null, [cell('tableHeader', 'a|b'), cell('tableHeader', '')]),
      schema.node('tableRow', null, [cell('tableCell', 'one', 'two'), cell('tableCell', 'x')]),
    ]);
    expect(blockMarkdown(table, NONE)).toBe('| a\\|b |   |\n| --- | --- |\n| one two | x |');
  });
});

const text = (t: string, ...marks: Mark[]) => schema.text(t, marks);
const bold = schema.marks.bold?.create() as Mark;
const italic = schema.marks.italic?.create() as Mark;
const code = schema.marks.code?.create() as Mark;
const link = (href: string) => schema.marks.link?.create({ href }) as Mark;
const para = (...nodes: PmNode[]) => schema.node('paragraph', null, nodes);

describe('marks as the editor writes them', () => {
  it.each<[string, PmNode, string]>([
    ['bold with italic inside', para(text('a ', bold), text('b', bold, italic), text(' c', bold)), '**a *b* c**'],
    ['a space at a mark’s edge goes outside it', para(text('bold ', bold), text('then')), '**bold** then'],
    [
      'code inside a link',
      para(text('see ', link('https://example.com/')), text('x', link('https://example.com/'), code)),
      '[see `x`](https://example.com/)',
    ],
    [
      'an address shown as itself',
      para(text('https://example.com/a', link('https://example.com/a'))),
      '<https://example.com/a>',
    ],
    ['a link to a javascript: address is its text', para(text('click', link('javascript:alert(1)'))), 'click'],
    [
      'two links side by side',
      para(text('a', link('https://a.example/')), text('b', link('https://b.example/'))),
      '[a](https://a.example/)[b](https://b.example/)',
    ],
    [
      'a bang before a link',
      para(text('Wow!'), text('link', link('https://example.com/'))),
      'Wow\\![link](https://example.com/)',
    ],
    [
      'an image',
      para(schema.node('mdImage', { src: 'https://example.com/i.png', alt: 'a pic' })),
      '![a pic](https://example.com/i.png)',
    ],
    ['a hard break', para(text('a'), schema.node('hardBreak'), text('# b')), 'a\\\n\\# b'],
  ])('%s', (_, node, md) => {
    expect(blockMarkdown(node, NONE)).toBe(md);
  });

  it('writes italic next to bold so it reads back', () => {
    const node = para(text('a', italic), text('b', bold));
    const md = freshMarkdown(node, NONE) ?? '';
    expect(meaning(docOf(md).child(0))).toBe(meaning(node));
  });

  it('joins pieces without making a bang into an image', () => {
    expect(join('a!', '[b](u)')).toBe('a\\![b](u)');
    expect(join('a\\!', '[b](u)')).toBe('a\\![b](u)');
    expect(join('a!', 'b')).toBe('a!b');
  });
});

describe('prose written afresh reads back as it was', () => {
  // Whole words with marks and the punctuation people put after them: every one must survive being written.
  const WORDS = ['plan', 'the', 'v2', 'Ünïcode', 'snake_case', 'C#', 'a*b', '[draft]', '<tag>', '50%', 'it’s', 'e.g.'];
  const MARKS = ['bold', 'italic', 'strike', 'code', 'link'];
  let seed = 7;
  const rnd = (n: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const markOf = (name: string) =>
    (name === 'link'
      ? schema.marks.link?.create({ href: 'https://example.com/' })
      : schema.marks[name]?.create()) as Mark;

  function sentence(): PmNode {
    const nodes: PmNode[] = [];
    const n = 1 + rnd(6);
    for (let p = 0; p < n; p++) {
      const marks = MARKS.filter(() => rnd(4) === 0).map(markOf);
      nodes.push(schema.text((WORDS[rnd(WORDS.length)] ?? 'x') + (['', '', '.', ',', '!', ':'][rnd(6)] ?? ''), marks));
      if (p < n - 1) nodes.push(schema.text(' '));
    }
    return para(...nodes);
  }

  it('in 1000 sentences', () => {
    const failed: string[] = [];
    for (let i = 0; i < 1000; i++) {
      const node = sentence();
      const md = freshMarkdown(node, NONE) ?? '';
      const back = readDoc(md, schema)?.doc.child(0);
      if (!back || meaning(back) !== meaning(node)) failed.push(md);
    }
    expect(failed).toEqual([]);
  });
});
