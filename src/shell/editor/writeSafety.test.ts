// What the rich editor writes never means anything other than what the person sees: blocks stay apart however they're
// moved, each block written afresh reads back as itself, and a block that can't be written that way isn't written.

import { Fragment, type MarkType, type Node as PmNode } from '@tiptap/pm/model';
import { Transform } from '@tiptap/pm/transform';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { type MdBlock, parseMarkdown } from '../../shared/markdown.ts';
import { anyEnds, cr, crlf, lfOnly, mixedEnds } from './corpus.ts';
import { applyFixes, fixNames } from './fixes.ts';
import { readBlock } from './fresh.ts';
import { strictJson } from './fromMd.ts';
import { holds, isPiece, standIns } from './pieces.ts';
import { editorSchema } from './schema.ts';
import {
  freshMarkdown,
  meaning,
  type ReadDoc,
  readDoc,
  sourcesOf,
  writeBlock,
  writeDoc,
  writeDocument,
} from './sourceDoc.ts';

// Thousands of seeded cases, all synchronous: a busy machine can take far longer than any limit by the clock, and
// nothing here is about speed (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const schema = editorSchema();
const NONE = { before: null, after: null };

function read(body: string): ReadDoc {
  const r = readDoc(body, schema);
  if (!r) throw new Error('not read');
  return r;
}

const para = (text: string) => schema.node('paragraph', null, text ? [schema.text(text)] : []);
const children = (doc: PmNode) => doc.content.content.slice();
const withChildren = (doc: PmNode, nodes: PmNode[]) => doc.copy(Fragment.from(nodes));

/** The document after an edit, written with the sources it was read with. */
function edited(body: string, edit: (nodes: PmNode[]) => PmNode[]): string | null {
  const r = read(body);
  const sources = sourcesOf(r.doc, r);
  return writeDoc(withChildren(r.doc, edit(children(r.doc))), sources);
}

/** What each part reads as, on its own: the document has to read as all of them, one after the other. */
const partsRead = (...parts: string[]): MdBlock[] => parts.flatMap((p) => parseMarkdown(p));

describe('a block that runs to the end of the document', () => {
  it('stays closed off when a paragraph is added after an unclosed fence', () => {
    const out = edited('Intro\n\n```\ncode', (n) => [...n, para('new para')]);
    expect(out).not.toBeNull();
    expect(parseMarkdown(out ?? '')).toEqual(partsRead('Intro', '```\ncode\n```', 'new para'));
  });

  it('stays closed off when the unclosed fence is moved to the top', () => {
    const out = edited('A\n\nB\n\n```\ncode', ([a, b, fence]) => [fence, a, b] as PmNode[]);
    expect(parseMarkdown(out ?? '')).toEqual(partsRead('```\ncode\n```', 'A', 'B'));
  });

  it.each([
    ['A\n\n<pre>\nx', '<pre>\nx\n</pre>'],
    ['A\n\n<!-- note', '<!-- note\n-->'],
    ['A\n\n<script>\nx', '<script>\nx\n</script>'],
    ['A\n\n<?php x', '<?php x\n?>'],
    ['A\n\n<![CDATA[ x', '<![CDATA[ x\n]]>'],
    ['A\n\n<!DOCTYPE x', '<!DOCTYPE x\n>'],
  ])('stays closed off when something is typed after raw HTML that is never closed: %j', (body, closed) => {
    const out = edited(body, (n) => [...n, para('typed after')]);
    expect(parseMarkdown(out ?? '')).toEqual(partsRead('A', closed, 'typed after'));
  });

  it('is left unclosed while it is still last', () => {
    const body = 'Intro\n\n```\ncode';
    expect(edited(body, ([, fence]) => [para('Intro!'), fence] as PmNode[])).toBe('Intro!\n\n```\ncode');
  });
});

describe('two blocks kept as written that become neighbours', () => {
  const dropMiddle = (n: PmNode[]) => [n[0], n[2]] as PmNode[];

  it('keeps two bullet lists apart when the paragraph between them is deleted', () => {
    const out = edited('- a\n- b\n\nmiddle\n\n- c\n- d\n', dropMiddle);
    const lists = parseMarkdown(out ?? '');
    expect(lists.map((b) => b.t)).toEqual(['list', 'list']);
    expect(lists).toEqual(partsRead('- a\n- b', '- c\n- d'));
  });

  it('keeps two numbered lists apart', () => {
    const out = edited('1. a\n\nmiddle\n\n1. c\n', dropMiddle);
    expect(parseMarkdown(out ?? '')).toEqual(partsRead('1. a', '1. c'));
  });

  it.each([
    ['Para.\n\n<div>x</div>\n', '*', 'Para.\n\n*\n'],
    ['- a\n\n<div>x</div>\n', '1.', '- a\n\n1.\n'],
    ['- a\n\n<div>x</div>\n', '-', '* a\n\n-\n'],
    ['<div>x</div>\n\nPara.\n', '*', '*\n\nPara.\n'],
  ])('writes a block kept as written typed down to a marker: %j to %j', (body, typed, out) => {
    const kept = schema.node('mdKept', null, [schema.text(typed)]);
    expect(edited(body, (n) => n.map((x) => (x.type.name === 'mdKept' ? kept : x)))).toBe(out);
  });

  it('keeps a loose list loose when it is written again only for its marker', () => {
    const out = edited('- c\n\nmiddle\n\n- a\n\n- loose b\n', dropMiddle);
    expect(out).toBe('- c\n\n* a\n\n* loose b\n');
  });

  it('keeps indented code from joining the list before it', () => {
    const out = edited('- a\n\nmid\n\n    code\n', dropMiddle);
    expect(parseMarkdown(out ?? '')).toEqual(partsRead('- a', '    code'));
  });

  it.each([
    [
      '- see Ctrl\n\n  [Ctrl]: https://e.com\n- two\n\nSome text between.\n\n- press Esc\n\n  [Esc]: https://e.com\n',
      '- see Ctrl\n\n  [Ctrl]: https://e.com\n- two',
      '- press Esc\n\n  [Esc]: https://e.com',
    ],
    [
      '- docs\n\n  [docs]: https://e.com\n\nbetween\n\n- more\n\n  [more]: https://e.com\n',
      '- docs\n\n  [docs]: https://e.com',
      '- more\n\n  [more]: https://e.com',
    ],
  ])('keeps two lists kept as written apart with a line the reader shows as nothing: %j', (body, one, other) => {
    const out = edited(body, dropMiddle);
    expect(out).toBe(`${one}\n\n<!-- -->\n\n${other}\n`);
    expect(parseMarkdown(out ?? '')).toEqual(partsRead(one, other));
  });

  it('writes them as they were when they were neighbours from the start', () => {
    const body = '- a\n\n<!-- x -->\n\n- b\n';
    const r = read(body);
    expect(writeDoc(r.doc, sourcesOf(r.doc, r))).toBe(body);
  });
});

describe('the line that keeps two blocks apart (`<!-- -->`)', () => {
  const SEPARATED = '- see A\n\n  [A]: https://e.com\n\n<!-- -->\n\n- see B\n\n  [B]: https://e.com\n';

  it('is space between blocks in the editor, not a block of its own', () => {
    const r = read(SEPARATED);
    expect(r.doc.childCount).toBe(2);
    expect(r.doc.textContent).not.toContain('<!--');
    expect(writeDoc(r.doc, sourcesOf(r.doc, r))).toBe(SEPARATED);
  });

  it('stays while the blocks it keeps apart are still neighbours and need it', () => {
    const out = edited(`${SEPARATED}\nAfter.\n`, (n) => [n[0], n[1], para('After, changed.')] as PmNode[]);
    expect(out).toBe(`${SEPARATED}\nAfter, changed.\n`);
  });

  it('goes when a block between them keeps them apart', () => {
    const out = edited(SEPARATED, (n) => [n[0], para('Between.'), n[1]] as PmNode[]);
    expect(out).toBe('- see A\n\n  [A]: https://e.com\n\nBetween.\n\n- see B\n\n  [B]: https://e.com\n');
  });

  it('goes when one of them changed and they no longer run together', () => {
    const out = edited(SEPARATED, (n) => [para('Now a paragraph.'), n[1]] as PmNode[]);
    expect(out).toBe('Now a paragraph.\n\n- see B\n\n  [B]: https://e.com\n');
  });

  it('goes with the block it came after, when that one is deleted', () => {
    const out = edited(`Intro.\n\n${SEPARATED}`, (n) => [n[0], n[2]] as PmNode[]);
    expect(out).toBe('Intro.\n\n- see B\n\n  [B]: https://e.com\n');
  });

  it('does not pile up when a block is put between them and taken out again, three times', () => {
    let body = SEPARATED;
    for (let i = 0; i < 3; i++) {
      body = edited(body, (n) => [n[0], para('x'), n[1]] as PmNode[]) ?? '';
      body = edited(body, (n) => [n[0], n[2]] as PmNode[]) ?? '';
    }
    expect(body).toBe(SEPARATED);
  });
});

/** Text with marks, by name. */
const txt = (text: string, ...marks: string[]) =>
  schema.text(
    text,
    marks.map((m) => (schema.marks[m] as MarkType).create()),
  );
const paraOf = (...c: PmNode[]) => schema.node('paragraph', null, c);
/** A table of one cell, holding the inline content. */
const cellOf = (...c: PmNode[]) =>
  schema.node('table', null, [schema.node('tableRow', null, [schema.node('tableHeader', null, [paraOf(...c)])])]);

describe('a block kept as written whose neighbour changed', () => {
  it('still reads as it did, first in the document too', () => {
    const body = '    indented code\n2020. a year\n\n\n2020. a year\n<pre>\nunclosed pre';
    const r = read(body);
    const out = edited(body, (n) => n.slice(1));
    expect(parseMarkdown(out ?? '')).toEqual(parseMarkdown(body).slice(1));
    expect(r.doc.childCount).toBe(4);
  });
});

describe('a document with a definition right before a setext heading', () => {
  it('is edited as Markdown, as its blocks overlap', () => {
    expect(readDoc('[ref]: https://e.com\nSetext\n===\n\nPara.\n', schema)).toBeNull();
  });
});

describe('a document with a footnote and indented code', () => {
  it('writes a changed paragraph after the code, which the footnote’s definition doesn’t take in', () => {
    const body = '    code\n\n2020. a year\n\nPara.\n\nNote[^1].\n\n[^1]: the note\n';
    const out = edited(body, (nodes) => nodes.map((n, i) => (i === 2 ? para('Changed.') : n)));
    expect(out).toBe(body.replace('Para.', 'Changed.'));
  });
});

describe('whitespace and line breaks', () => {
  const reads = (node: PmNode) => {
    const md = freshMarkdown(node, NONE);
    if (md === null) return null;
    const back = parseMarkdown(md);
    const json = back.length === 1 && back[0] ? strictJson(back[0]) : null;
    return json ? meaning(schema.nodeFromJSON(json)) : null;
  };

  it('does not indent formatted text at the start of a paragraph into code', () => {
    const node = paraOf(txt('    hello', 'bold'), txt(' world'));
    expect(freshMarkdown(node, NONE)).toBe('**hello** world');
    expect(reads(node)).toBe(meaning(node));
  });

  it('does not indent formatted text after a line break into code', () => {
    const node = paraOf(txt('a'), schema.node('hardBreak'), txt('\tb', 'italic'));
    expect(freshMarkdown(node, NONE)).toBe('a\\\n*b*');
  });

  it('drops a line break at the end of a paragraph, rather than writing a backslash', () => {
    const node = paraOf(txt('a'), schema.node('hardBreak'));
    expect(freshMarkdown(node, NONE)).toBe('a');
    expect(reads(node)).toBe(meaning(node));
  });

  it('drops a line break at the start of a paragraph', () => {
    expect(freshMarkdown(paraOf(schema.node('hardBreak'), txt('a')), NONE)).toBe('a');
  });

  it('writes a line break inside formatting the same whatever marks the break has, as they don’t show', () => {
    const brk = (...marks: string[]) =>
      schema.nodes.hardBreak.create(
        null,
        null,
        marks.map((m) => (schema.marks[m] as MarkType).create()),
      );
    const around = (b: PmNode) => paraOf(txt('a', 'bold', 'strike'), b, txt('b', 'bold', 'strike', 'code'), txt('c'));
    const marked = writeBlock(around(brk('bold', 'strike', 'code')), NONE);
    const plain = writeBlock(around(brk()), NONE);
    expect(plain.md).toBe(marked.md);
    expect([marked.fixes, plain.fixes]).toEqual([[], []]);
  });

  it('writes `www.` before a line break so the address doesn’t take in the break’s backslash', () => {
    const node = paraOf(txt(' www.'), schema.node('hardBreak'), txt('x'));
    expect(freshMarkdown(node, NONE)).toBe('www\\.\\\nx');
    expect(reads(node)).toBe(meaning(node));
  });
});

/** A block as written, and the names of the marks taken off it, and how many letters are HTML in it. */
function written(node: PmNode) {
  const fresh = writeBlock(node, NONE);
  return { md: fresh.md, dropped: fixNames(fresh.fixes), coded: fresh.coded ?? 0, shown: fresh.node };
}

const link = (text: string, href: string) => schema.text(text, [schema.marks.link.create({ href })]);

describe('formatting Markdown can’t hold', () => {
  it('is taken off code with a backslash before a pipe among other formatted cells, and only there', () => {
    const table = schema.node('table', null, [
      schema.node(
        'tableRow',
        null,
        [txt('a\\|b', 'code'), txt('kept', 'bold')].map((t) => schema.node('tableHeader', null, [paraOf(t)])),
      ),
    ]);
    const fresh = writeBlock(table, NONE);
    expect(fresh.fixes).toHaveLength(1);
    expect(fixNames(fresh.fixes)).toEqual(['code']);
    expect(fresh.md).toContain('**kept**');
  });

  it('keeps a link whose address is spelled another way, written normalised, and takes one it can’t follow off, saying so', () => {
    const spelled = written(paraOf(link('x', 'HTTPS://E.COM')));
    expect([spelled.md, spelled.dropped]).toEqual(['[x](https://e.com/)', []]);
    const refused = written(paraOf(txt('see '), link('x', 'javascript:alert(1)')));
    expect([refused.md, refused.dropped]).toEqual(['see x', ['link']]);
  });

  it('is taken off code with a backslash before a pipe in a table cell, which is then text', () => {
    const result = written(cellOf(txt('a\\|b', 'code')));
    expect(result.dropped).toEqual(['code']);
    expect(parseMarkdown(result.md)).toEqual([
      { t: 'table', align: [null], head: [[{ t: 'text', text: 'a\\|b' }]], rows: [] },
    ]);
  });

  it('is not needed for a pipe in code, or in a link’s address, in a table cell', () => {
    expect(written(cellOf(txt('a|b', 'code')))).toMatchObject({ md: '| `a\\|b` |\n| --- |', dropped: [] });
    expect(written(cellOf(link('x', 'https://a.com/a|b'))).dropped).toEqual([]);
    expect(written(cellOf(link('https://a.com/a|b', 'https://a.com/a|b'))).dropped).toEqual([]);
  });

  it('writes an address with a non-breaking space in it', () => {
    const node = paraOf(link('https://a.com/a\u00a0b', 'https://a.com/a%C2%A0b'));
    expect(outcome(node)).not.toBe('wrong');
    expect(outcome(node)).not.toBe('unsaved');
  });

  it('always writes text with no formatting, whatever it holds', () => {
    const random = seeded(11);
    const all = [...ALPHA, ...MORE, ...URLS];
    for (let i = 0; i < 2000; i++) {
      const block = random.pick(FUZZ_BLOCKS);
      let text = '';
      for (let n = 1 + Math.floor(random.rnd() * 30); n > 0; n--) text += random.pick(all);
      const node = block(schema.text(text));
      expect(() => written(node), JSON.stringify(text)).not.toThrow();
      expect(written(node).dropped).toEqual([]);
    }
  });

  it('is taken off in a document, which is written and says what was taken off where', () => {
    const r = read('Hello\n\nWorld\n');
    const bad = paraOf(txt('see '), link('x', 'javascript:alert(1)'));
    const doc = withChildren(r.doc, [children(r.doc)[0] as PmNode, bad]);
    const out = writeDocument(doc, sourcesOf(r.doc, r));
    expect(out.markdown).toBe('Hello\n\nsee x\n');
    // The link is at 1 + 4 in the second block, which starts after the first (7 long).
    expect(out.fixes).toEqual([{ from: 7 + 5, to: 7 + 6, mark: 'link' }]);
    expect(doc.textBetween(12, 13)).toBe('x');
  });
});

describe('formatting held by writing the letter beside it as HTML', () => {
  it.each([
    ['bold up to a colon', [txt('Note:', 'bold'), txt('text')], '**Note:**&#116;ext', 1],
    ['italic up to a stop', [txt('so.', 'italic'), txt('then')], '*so.*&#116;hen', 1],
    ['struck up to a bracket', [txt('x'), txt('(old)', 'strike'), txt('y')], '&#120;~~(old)~~&#121;', 2],
    ['bold from a quote', [txt('say'), txt('“hi', 'bold'), txt(' x')], 'sa&#121;**“hi** x', 1],
    ['bold up to CJK punctuation', [txt('注意：', 'bold'), txt('请看')], '**注意：**&#35831;看', 1],
    ['bold code then kana', [txt('npm install', 'bold', 'code'), txt('を実行')], '**`npm install`**&#12434;実行', 1],
    ['bold code then a plural s', [txt('two '), txt('Node', 'bold', 'code'), txt('s')], 'two **`Node`**&#115;', 1],
    ['italic code then a letter', [txt('the '), txt('foo', 'italic', 'code'), txt('s')], 'the *`foo`*&#115;', 1],
    ['struck code then a letter', [txt('old', 'strike', 'code'), txt('y')], '~~`old`~~&#121;', 1],
    ['one letter between two', [txt('(a)', 'bold'), txt('x'), txt('(b)', 'bold')], '**(a)**&#120;**(b)**', 1],
    ['a letter past the first plane', [txt('a.', 'bold'), txt('𠮷野')], '**a.**&#134071;野', 1],
  ])('%s', (_, content, md, coded) => {
    for (const block of FUZZ_BLOCKS) {
      const node = block(...(content as PmNode[]));
      const result = written(node);
      expect(result.dropped).toEqual([]);
      expect(result.coded).toBe(coded);
      expect(result.md).toContain(md);
      // The editor and a reader both have the block it was, with no tag or code to see.
      expect(meaning(readBlock(result.md, schema) as PmNode)).toBe(meaning(node));
      expect(JSON.stringify(parseMarkdown(result.md))).not.toContain('&#');
    }
  });

  it.each([
    ['a space after it', [txt('Note:', 'bold'), txt(' text')], '**Note:** text'],
    ['punctuation after it', [txt('Note.', 'bold'), txt(', so')], '**Note.**, so'],
    ['a letter at its end', [txt('Note', 'bold'), txt(': text')], '**Note**: text'],
    ['punctuation outside it', [txt('Note:'), txt('text', 'bold')], 'Note:**text**'],
  ])('is not needed with %s, and nothing is coded', (_, content, md) => {
    expect(written(paraOf(...(content as PmNode[])))).toMatchObject({ md, dropped: [], coded: 0 });
  });

  it('codes only the letters that need it, among other formatted words', () => {
    const result = written(
      paraOf(txt('x'), txt('a', 'bold'), txt('c', 'bold', 'code'), txt('y'), txt(' and '), txt('kept', 'bold')),
    );
    expect(result).toMatchObject({ md: 'x**a`c`**&#121; and **kept**', dropped: [], coded: 1 });
  });

  it('leaves a character code a person typed as the text it is', () => {
    const node = paraOf(txt('&#116;:', 'bold'), txt('&#116;'));
    const result = written(node);
    expect(result.dropped).toEqual([]);
    expect(meaning(readBlock(result.md, schema) as PmNode)).toBe(meaning(node));
  });

  it('is counted in a document, for the blocks written afresh and not those kept as they were', () => {
    const r = read('**Old:**&#116;ext\n\nWorld\n');
    expect(writeDocument(r.doc, sourcesOf(r.doc, r))).toEqual({
      markdown: '**Old:**&#116;ext\n\nWorld\n',
      fixes: [],
      coded: 0,
    });
    const doc = withChildren(r.doc, [children(r.doc)[0] as PmNode, paraOf(txt('Note:', 'bold'), txt('text'))]);
    expect(writeDocument(doc, sourcesOf(r.doc, r))).toEqual({
      markdown: '**Old:**&#116;ext\n\n**Note:**&#116;ext\n',
      fixes: [],
      coded: 1,
    });
  });
});

describe('a block written another way than usual', () => {
  it.each([
    ['other delimiters', paraOf(txt('a'), txt('*', 'italic'), txt('b'))],
    [
      'emphasis split at code',
      paraOf(txt('x '), txt('a', 'bold'), txt('c', 'bold', 'code'), txt('b', 'bold'), txt(' y')),
    ],
    ['a letter coded after punctuation in bold', paraOf(txt('Note:', 'bold'), txt('text'))],
    ['two links to one address side by side', paraOf(link('a', 'https://e.com/'), link('b', 'https://e.com/'))],
    ['a letter coded after code in bold', paraOf(txt('two '), txt('Node', 'bold', 'code'), txt('s'))],
    ['formatting taken off', paraOf(txt('see '), link('x', 'javascript:alert(1)'))],
  ])('opens formatted again, never kept as written: %s', (_, node) => {
    const md = freshMarkdown(node, NONE);
    const back = read(`${md}\n`).doc;
    expect(back.firstChild?.type.name).toBe('paragraph');
    expect(freshMarkdown(back.firstChild as PmNode, NONE)).toBe(md);
  });
});

/** The one block Markdown reads as. */
function readBlockOf(md: string): PmNode {
  const r = read(`${md}\n`).doc;
  expect(r.childCount).toBe(1);
  return r.child(0);
}

describe('what Enter leaves in a container', () => {
  const t = (x: string) => schema.text(x);
  const pa = (...c: PmNode[]) => schema.node('paragraph', null, c);
  const li = (...c: PmNode[]) => schema.node('listItem', null, c);
  const task = (...c: PmNode[]) => schema.node('taskItem', { checked: false }, c);
  const quote = (...c: PmNode[]) => schema.node('blockquote', null, c);
  const table = (cell: PmNode) =>
    schema.node('table', null, [
      schema.node('tableRow', null, [schema.node('tableHeader', null, [pa(t('h'))])]),
      schema.node('tableRow', null, [cell]),
    ]);
  const br = () => schema.nodes.hardBreak.create();

  // Written as nothing where it's empty, as an empty paragraph at the top is; the editor keeps it, to be typed in.
  it.each([
    ['a quote, then an empty paragraph', quote(pa(t('a')), pa()), '> a'],
    ['an empty paragraph, then a quote', quote(pa(), pa(t('a'))), '> a'],
    ['a quote of nothing', quote(pa()), ''],
    ['an item, then an empty paragraph', schema.node('bulletList', null, [li(pa(t('a')), pa())]), '- a'],
    ['an item starting empty', schema.node('bulletList', null, [li(pa(), pa(t('a')))]), '- a'],
    ['an empty task', schema.node('taskList', null, [task(pa(t('a'))), task(pa())]), '- [ ] a'],
    ['only an empty task', schema.node('taskList', null, [task(pa())]), ''],
    ['a task, then an empty paragraph', schema.node('taskList', null, [task(pa(t('a')), pa())]), '- [ ] a'],
    ['an item of a line break', schema.node('bulletList', null, [li(pa(t('a'))), li(pa(br()))]), '- a'],
    ['an empty item', schema.node('bulletList', null, [li(pa())]), ''],
    ['a quote of a line break', quote(pa(t('a')), pa(br(), t(' '))), '> a'],
  ])('%s', (_, node, md) => {
    const fresh = writeBlock(node, NONE);
    expect(fresh.md).toBe(md);
    expect(fresh.fixes).toEqual([]);
  });

  const hr = () => schema.node('horizontalRule');
  const ol = (start: number, ...items: PmNode[]) => schema.node('orderedList', { start }, items);
  const tasks = (...items: PmNode[]) => schema.node('taskList', null, items);
  // Written so they read back as what's shown, the block after an empty task never taking its line as a heading's.
  it.each([
    ['an empty task, then a rule', tasks(task(pa(t('t1'))), task(pa(), hr()))],
    ['a task emptied above a rule', tasks(task(pa(), hr()))],
    ['an empty task, then a list from 4', tasks(task(pa(), ol(4, li(pa(t('y'))))))],
    ['a task, then a list from 4', tasks(task(pa(t('x')), ol(4, li(pa(t('y'))))))],
    ['an item, then a list from 4', schema.node('bulletList', null, [li(pa(t('x')), ol(4, li(pa(t('y')))))])],
    ['an item, then a list from 1', schema.node('bulletList', null, [li(pa(t('x')), ol(1, li(pa(t('y')))))])],
  ])('reads back as it is: %s', (_, node) => {
    const fresh = writeBlock(node, NONE);
    expect(fresh.fixes).toEqual([]);
    expect(meaning(readBlockOf(fresh.md))).toBe(meaning(node));
  });

  // A line after a line break that would make the paragraph a table (its delimiter row), in each container.
  const broken = (after: string) => pa(t('Name'), schema.nodes.hardBreak.create(), t(after));
  const delimiters = ['|---|', '|-', ':-', '| - |', '|:-|-:'];
  it.each(
    delimiters.flatMap((d) => [
      [`a paragraph, then ${d}`, broken(d)],
      [`an item, then ${d}`, schema.node('bulletList', null, [li(broken(d))])],
      [`a task, then ${d}`, schema.node('taskList', null, [schema.node('taskItem', null, [broken(d)])])],
      [`a quote, then ${d}`, schema.node('blockquote', null, [broken(d)])],
    ]),
  )('reads back as it is after a line break: %s', (_, node) => {
    const fresh = writeBlock(node as PmNode, NONE);
    expect(fresh.fixes).toEqual([]);
    expect(meaning(readBlockOf(fresh.md))).toBe(meaning(node as PmNode));
  });

  it.each([
    ['two paragraphs', schema.node('tableCell', null, [pa(t('a')), pa(t('b'))]), 'a b'],
    ['a paragraph and an empty one', schema.node('tableCell', null, [pa(t('a')), pa()]), 'a'],
    [
      'a list',
      schema.node('tableCell', null, [schema.node('bulletList', null, [li(pa(t('a'))), li(pa(t('b')))])]),
      'a b',
    ],
  ])('writes a table cell holding %s as one line, and the editor shows that line', (_, cell, line) => {
    const fresh = writeBlock(table(cell), NONE);
    expect(fresh.md).toBe(`| h |\n| --- |\n| ${line} |`);
    const shownCell = fresh.node.child(1).child(0);
    expect(shownCell.childCount).toBe(1);
    expect(shownCell.textContent).toBe(line);
    expect(fresh.fixes.length).toBeGreaterThan(0);
  });

  it('brings the editor in line for a cell in a document, past blocks before it', () => {
    const r = read('Intro\n\n| h |\n| - |\n| x |\n\nAfter\n');
    const doc = r.doc;
    const tablePos = doc.child(0).nodeSize;
    const cellPos = tablePos + 1 + doc.child(1).child(0).nodeSize + 1;
    const tr = new Transform(doc).insert(cellPos + doc.child(1).child(1).child(0).nodeSize - 1, pa(t('y')));
    const written = writeDocument(tr.doc, sourcesOf(doc, r));
    expect(written.markdown).toBe('Intro\n\n| h |\n| --- |\n| x y |\n\nAfter\n');
    const shown = applyFixes(new Transform(tr.doc), written.fixes).doc;
    expect(shown.child(1).child(1).child(0).textContent).toBe('x y');
    expect(shown.child(2).textContent).toBe('After');
  });
});

describe('a heading', () => {
  it.each([['#'], ['a #'], ['C#'], ['a ##']])('keeps a # at its end: %j', (text) => {
    const node = schema.node('heading', { level: 1 }, [schema.text(text)]);
    const md = freshMarkdown(node, NONE);
    expect(md).not.toBeNull();
    expect(parseMarkdown(md ?? '')).toEqual([{ t: 'heading', depth: 1, children: [{ t: 'text', text }] }]);
  });
});

describe('a table', () => {
  it('can be written with a row added below an aligned head, as its column is aligned in Markdown', () => {
    const table = read('| a |\n| :-: |\n| 1 |\n').doc.child(0);
    const row = schema.node('tableRow', null, [schema.node('tableCell', null, [para('2')])]);
    const grown = table.copy(table.content.addToEnd(row));
    expect(freshMarkdown(grown, NONE)).toBe('| a |\n| :-: |\n| 1 |\n| 2 |');
  });
});

describe('a code block’s language and a list’s number', () => {
  it('writes an empty language as none', () => {
    const node = schema.node('codeBlock', { language: '' }, [schema.text('x')]);
    expect(written(node)).toMatchObject({ md: '```\nx\n```', dropped: [] });
  });

  it('keeps every space and blank line in code', () => {
    const code = (text: string) => schema.node('codeBlock', null, [schema.text(text)]);
    expect(meaning(code('a\n\n  b'))).not.toBe(meaning(code('a\n b')));
  });

  it('keeps a language with a backtick in it, behind tildes', () => {
    const node = schema.node('codeBlock', { language: 'a`b' }, [schema.text('x')]);
    expect(freshMarkdown(node, NONE)).toBe('~~~a`b\nx\n~~~');
  });

  it('writes the numbers after a start near the limit so they stay a list', () => {
    const item = (s: string) => schema.node('listItem', null, [schema.node('paragraph', null, [schema.text(s)])]);
    const list = schema.node('orderedList', { start: 999_999_999 }, [item('a'), item('b')]);
    const md = freshMarkdown(list, NONE) ?? '';
    expect(parseMarkdown(md).map((b) => b.t)).toEqual(['list']);
  });
});

/** A seeded random number from 0 up to 1, and a random one of some things. */
function seeded(seed: number) {
  let s = seed;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  return { rnd, pick: <T>(a: T[]): T => a[Math.floor(rnd() * a.length)] as T };
}

const FUZZ_MARKS = ['bold', 'italic', 'strike', 'code', 'link'];
const markOf = (name: string) =>
  name === 'link' ? schema.marks.link.create({ href: 'https://e.com/' }) : (schema.marks[name] as MarkType).create();

/** One to four pieces of random text, each with random marks (code excludes nothing in this schema). */
function randomInline({ rnd, pick }: ReturnType<typeof seeded>, alphabet: string[]): PmNode[] {
  const out: PmNode[] = [];
  for (let k = 1 + Math.floor(rnd() * 4); k > 0; k--) {
    let text = '';
    for (let n = 1 + Math.floor(rnd() * 6); n > 0; n--) text += pick(alphabet);
    out.push(schema.text(text, FUZZ_MARKS.filter(() => rnd() < 0.25).map(markOf)));
  }
  return out;
}

const FUZZ_BLOCKS = [paraOf, (...c: PmNode[]) => schema.node('heading', { level: 2 }, c), cellOf];

/** A written block read on its own: by the reader's parser, or the editor's where the block has pieces kept as written. */
function readAlone(md: string, shown: PmNode): PmNode | null {
  if (holds(shown, isPiece)) return readBlock(md, schema, standIns(shown));
  const back = parseMarkdown(md);
  const json = back.length === 1 && back[0] ? strictJson(back[0]) : null;
  return json ? schema.nodeFromJSON(json) : null;
}

/**
 * How a block written afresh fares: written as what it is; written as what the editor then shows, with formatting
 * Markdown can't hold taken off; written as something else (never); or not written at all (never).
 */
function outcome(node: PmNode): 'same' | 'dropped' | 'wrong' | 'unsaved' {
  let fresh: ReturnType<typeof writeBlock>;
  try {
    fresh = writeBlock(node, NONE);
  } catch {
    return 'unsaved';
  }
  const shown = fresh.node;
  // Nothing but spaces and line breaks: an empty paragraph, which is written as nothing.
  if (fresh.md === '' && meaning(shown) === meaning(schema.node('paragraph'))) return 'same';
  const back = readAlone(fresh.md, shown);
  // Exactly what the editor shows: emphasis left off punctuation, where it can't be written otherwise, is off it there too.
  const same = back && meaning(back) === meaning(shown);
  if (!same) return 'wrong';
  return fresh.fixes.length ? 'dropped' : 'same';
}

/**
 * A seeded run of random formatted blocks: every one is written, and reads back as exactly what the editor shows.
 */
function fuzz(seed: number, count: number, make: (r: ReturnType<typeof seeded>) => PmNode) {
  const random = seeded(seed);
  const counts = { same: 0, dropped: 0, wrong: 0, unsaved: 0 };
  const samples: string[] = [];
  for (let i = 0; i < count; i++) {
    const node = make(random);
    const result = outcome(node);
    counts[result]++;
    if ((result === 'wrong' || result === 'unsaved') && samples.length < 5) {
      samples.push(`${result} ${JSON.stringify(node.toJSON())}`);
    }
  }
  return { ...counts, total: count, samples };
}

/** Random text, dense with punctuation, in a paragraph, heading or table cell. */
const dense = (alphabet: string[]) => (r: ReturnType<typeof seeded>) =>
  r.pick(FUZZ_BLOCKS)(...randomInline(r, alphabet));

/** What the editor keeps as pieces, each read from a line with what it's defined as. */
const PIECES = [
  '[^1]',
  '[text][ref]',
  '[ref][]',
  '[ref]',
  '![a][ref]',
  '[a *b* `c`](https://e.com "t")',
  '![i](https://e.com/i.png "t")',
  '<br>',
].map((md) => {
  const found = readBlock(`a ${md} b`, schema, '[ref]: https://e.com/r\n\n[^1]: note\n\n<!-- -->\n\n')?.child(1);
  if (!found || !isPiece(found)) throw new Error(`${md} is not a piece`);
  return found;
});

/** The same random text with pieces kept as written in it, each with random marks. */
const withPieces = (alphabet: string[]) => (r: ReturnType<typeof seeded>) => {
  const nodes = randomInline(r, alphabet).flatMap((text) => [
    text,
    ...(r.rnd() < 0.5
      ? [
          r.pick(PIECES).mark(
            FUZZ_MARKS.slice(0, 3)
              .filter(() => r.rnd() < 0.2)
              .map(markOf),
          ),
        ]
      : []),
  ]);
  return r.pick(FUZZ_BLOCKS)(...(r.rnd() < 0.5 ? nodes.reverse() : nodes), r.pick(PIECES));
};

const ALPHA = ['a', 'b', ' ', '*', '_', '`', '\\', '[', ']', '(', ')', '!', '<', '>', '&', '#', '-', '+', '=', '|'];
const ZERO_WIDTH = String.fromCharCode(0x200b);
const MORE = [
  '~',
  '1',
  '.',
  ':',
  'h',
  'w',
  '\n',
  '\t',
  '"',
  "'",
  '$',
  '{',
  '}',
  '@',
  ZERO_WIDTH,
  'é',
  'x',
  'amp;',
  ':)',
];
const URLS = ['https://e.co', 'www.e.co', 'a@b.co', 'http://x.org/a_b'];

describe('random formatted text', () => {
  it.each([
    ['without addresses', 1, [...ALPHA, ...MORE]],
    ['with addresses', 7, [...ALPHA, ...MORE, ...URLS]],
  ])('is always written, and never reads back as anything else, %s', (_, seed, alphabet) => {
    const result = fuzz(seed as number, 3000, dense(alphabet as string[]));
    expect(result.samples).toEqual([]);
    expect(result.wrong + result.unsaved).toBe(0);
    // Next to nothing is taken off, even in text this dense with punctuation: letters beside emphasis are coded instead.
    expect(result.dropped).toBeLessThan(result.total * 0.01);
  });

  it('is always written with footnotes, references and titled links in it, and never reads back as anything else', () => {
    const result = fuzz(5, 3000, withPieces([...ALPHA, ...MORE]));
    expect(result.samples).toEqual([]);
    expect(result.wrong + result.unsaved).toBe(0);
    // More than in text alone: each piece is one more place where emphasis can't open or close against punctuation, and
    // about one in six of these is only the space that keeps `[ref]` apart from a bracket after it.
    expect(result.dropped).toBeLessThan(result.total * 0.04);
  });
});

describe('the last resort: a block made plain text', () => {
  const kept = (text: string) => schema.node('mdKept', null, text ? [schema.text(text)] : []);
  const item = (...c: PmNode[]) => schema.node('listItem', null, c);

  it('writes a block it can’t otherwise write as its text, and the editor shows that text', () => {
    // A block kept as written can't be in a list (the schema says so); were one ever there, it's still written.
    // `copy` doesn't check its content, as `create` does.
    const odd = schema.node('bulletList', null, [
      item(para('a')).copy(Fragment.from([para('a'), kept('<div>x</div>')])),
    ]);
    const fresh = writeBlock(odd, NONE);
    expect(fixNames(fresh.fixes)).toEqual(['flat']);
    expect(fresh.node.type.name).toBe('paragraph');
    expect(fresh.node.textContent).toBe('a<div>x</div>');
    expect(meaning(readBlockOf(fresh.md))).toBe(meaning(fresh.node));
    const shown = applyFixes(new Transform(schema.node('doc', null, [odd])), fresh.fixes).doc;
    expect(shown.firstChild?.eq(fresh.node)).toBe(true);
  });
});

describe('a block typed into with a fence opened past its first line', () => {
  it.each([['[re\n```f]'], ['[ref]: x\n```:y'], ['a\n~~~~\nb']])('is closed, not made plain text: %j', (typed) => {
    const r = read('Intro\n\n<div>x</div>\n\nPara.\n');
    const kept = schema.node('mdKept', null, [schema.text(typed)]);
    const written = writeDocument(withChildren(r.doc, [r.doc.child(0), kept, para('Changed.')]), sourcesOf(r.doc, r));
    expect(written.fixes).toEqual([]);
    expect(written.markdown.startsWith(`Intro\n\n${typed}\n`)).toBe(true);
    expect(written.markdown.endsWith('\n\nChanged.\n')).toBe(true);
  });
});

describe('a definition typed into a block kept as written', () => {
  it('is written as typed, though it changes what a reference before it reads as', () => {
    const r = read('[r\nef]\n\n<div>x</div>\n');
    const typed = schema.node('mdKept', null, [schema.text('[r ef]: https://e.com')]);
    const written = writeDocument(withChildren(r.doc, [r.doc.child(0), typed]), sourcesOf(r.doc, r));
    expect(written.fixes).toEqual([]);
    expect(written.markdown).toBe('[r\nef]\n\n[r ef]: https://e.com\n');
  });
});

describe('the last resort for blocks that can’t be kept apart', () => {
  it('makes a changed block that would take in the one after it plain text, and the editor shows it so', () => {
    const body = 'Intro\n\n<div>x</div>\n\n> quote\n\nEnd *here*.\n';
    const r = read(body);
    // The kept block typed into so raw HTML opens on its second line and runs on, which nothing closes.
    const typed = schema.node('mdKept', null, [schema.text('a\n<pre>')]);
    const doc = withChildren(r.doc, [r.doc.child(0), typed, r.doc.child(2), para('End changed.')]);
    const written = writeDocument(doc, sourcesOf(r.doc, r));
    expect(fixNames(written.fixes)).toEqual(['flat']);
    const shown = applyFixes(new Transform(doc), written.fixes).doc;
    expect(shown.child(1).type.name).toBe('paragraph');
    expect(shown.child(3).textContent).toBe('End changed.');
    const back = read(written.markdown).doc;
    expect(back.childCount).toBe(4);
    for (let i = 0; i < 4; i++) expect(meaning(back.child(i))).toBe(meaning(shown.child(i)));
    expect(written.markdown).toContain('> quote\n\nEnd changed.\n');
  });
});

describe('a document with Windows, old Mac or mixed line endings', () => {
  const swap = (n: PmNode[]) => [n[1], n[0], ...n.slice(2)] as PmNode[];
  const BODIES = [
    'Intro\n\nSecond *em* para\nwrapped.\n\n- a\n- b\n\n> quote\n> two\n\n```\ncode\n```\n',
    '# Heading\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n    indented\n\n<div>\nhtml\n</div>\n',
    'A\n\n```\nunclosed',
    '- a\n- b\n\nmiddle\n\n- c\n- d\n',
  ];
  const draw = (seed: number) => {
    let s = seed;
    return () => {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
  };
  const EDITS: [string, (n: PmNode[]) => PmNode[]][] = [
    ['nothing', (n) => n],
    ['a paragraph added', (n) => [...n, para('new para')]],
    ['two blocks swapped', swap],
    ['the first block deleted', (n) => n.slice(1)],
    [
      'the first block typed into',
      (n) => [n[0]?.type.name === 'paragraph' ? para('typed') : (n[0] as PmNode), ...n.slice(1)],
    ],
  ];

  it.each(BODIES)('is read as no more than the text says: no carriage return in the editor (%#)', (body) => {
    for (const text of [crlf(body), mixedEnds(body, draw(3)), cr(body), anyEnds(body, draw(3))]) {
      const r = read(text);
      expect(JSON.stringify(r.doc.toJSON())).not.toContain('\\r');
      expect(r.sources.every((s) => !s.text.includes('\r') && !s.lead.includes('\r'))).toBe(true);
    }
  });

  it.each(BODIES)('is written back byte for byte when nothing changed (%#)', (body) => {
    for (const text of [
      crlf(body),
      mixedEnds(body, draw(5)),
      mixedEnds(body, draw(8)),
      cr(body),
      anyEnds(body, draw(5)),
    ]) {
      expect(edited(text, (n) => n)).toBe(text);
    }
  });

  it.each(BODIES.flatMap((b) => EDITS.map(([name, edit]) => [name, b, edit] as const)))(
    'writes what changed with its line endings, and the rest as it was: %s (%#)',
    (_name, body, edit) => {
      const plain = edited(body, edit) ?? '';
      expect(edited(crlf(body), edit)).toBe(crlf(plain));
      expect(edited(cr(body), edit)).toBe(cr(plain));
      // Mixed: unchanged blocks keep each line's own ending; seen as LF, it is what the LF text gives.
      const mixed = mixedEnds(body, draw(11));
      expect(lfOnly(edited(mixed, edit) ?? '')).toBe(plain);
      expect(lfOnly(edited(anyEnds(body, draw(12)), edit) ?? '')).toBe(plain);
    },
  );

  it('uses the ending most lines have for a block that is written afresh', () => {
    const mostly = 'one\r\n\r\ntwo\r\nlines\n\nthree\r\n';
    const out = edited(mostly, (n) => [...n.slice(0, 1), para('a\nb'), ...n.slice(2)]) ?? '';
    expect(out.startsWith('one\r\n\r\n')).toBe(true);
    expect(out.endsWith('three\r\n')).toBe(true);
    const fewer = 'one\n\ntwo\r\nlines\n\nthree\n';
    expect(edited(fewer, (n) => [...n.slice(0, 1), para('x'), ...n.slice(2)])).toBe('one\n\nx\n\nthree\n');
  });

  it('keeps a line end of a carriage return apart from a line feed written after it', () => {
    // The code is never closed, so it ends with its last line's end: LF straight after it would make one end of two.
    const text = 'one\n\ntwo\n\n<pre>\nx\n</pre>\n\n```\ncode\r';
    expect(edited(text, (n) => n)).toBe(text);
    expect(lfOnly(edited(text, (n) => [...n, para('after')]) ?? '')).toBe(
      edited(lfOnly(text), (n) => [...n, para('after')]),
    );
  });
});
