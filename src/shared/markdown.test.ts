import { parse as parseEvents, preprocess } from 'micromark';
import { gfm } from 'micromark-extension-gfm';
import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { MAX_DOC } from './docs.ts';
import {
  boundMarkdown,
  MAX_NODES,
  type MdBlock,
  type MdInline,
  parseDocument,
  parseForEditor,
  parseMarkdown,
  parseMarkdownSpans,
  REST_NOTE,
  safeHref,
} from './markdown.ts';

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

// The parser stays the real one unless a test asks it to fail, to show what parseMarkdown does when it does.
const parser = vi.hoisted(() => ({ fail: false }));
vi.mock('mdast-util-from-markdown', async (load) => {
  const real = await load<typeof import('mdast-util-from-markdown')>();
  const fromMarkdown = ((...args: Parameters<typeof real.fromMarkdown>) => {
    if (parser.fail) throw new RangeError('Maximum call stack size exceeded');
    return real.fromMarkdown(...args);
  }) as typeof real.fromMarkdown;
  return { ...real, fromMarkdown };
});

const firstInlines = (md: string): MdInline[] => {
  const b = parseMarkdown(md)[0];
  if (!b || (b.t !== 'paragraph' && b.t !== 'heading')) throw new Error('not a paragraph');
  return b.children;
};

const walk = (nodes: MdInline[], found: MdInline[] = []): MdInline[] => {
  for (const n of nodes) {
    found.push(n);
    if ('children' in n) walk(n.children, found);
  }
  return found;
};

const inlineWords = (nodes: MdInline[]): string =>
  nodes
    .map((n) => {
      if (n.t === 'text' || n.t === 'code') return n.text;
      if (n.t === 'image') return n.alt;
      if (n.t === 'br') return ' ';
      return n.t === 'note' || n.t === 'piece' ? '' : inlineWords(n.children);
    })
    .join('');

const blockWords = (b: MdBlock): string[] => {
  if (b.t === 'heading' || b.t === 'paragraph') return [inlineWords(b.children)];
  if (b.t === 'code') return [b.text];
  if (b.t === 'quote') return b.children.flatMap(blockWords);
  if (b.t === 'list') return b.items.flatMap((item) => item.children.flatMap(blockWords));
  if (b.t === 'table') return [b.head, ...b.rows].map((row) => row.map(inlineWords).join(' '));
  return [];
};

/** The words of a parsed document on one line, cut at `max`, to compare what came out. */
const plainText = (blocks: MdBlock[], max: number) =>
  blocks.flatMap(blockWords).join(' ').replace(/\s+/g, ' ').trim().slice(0, max);

describe('parseMarkdown', () => {
  it('reads headings, paragraphs and marks', () => {
    const blocks = parseMarkdown('## Hi\n\nA *b* **c** ~~d~~ `e`\\\nf');
    expect(blocks[0]).toMatchObject({ t: 'heading', depth: 2 });
    const kinds = walk(firstInlines('A *b* **c** ~~d~~ `e`\\\nf')).map((n) => n.t);
    expect(kinds).toEqual(expect.arrayContaining(['em', 'strong', 'del', 'code', 'br']));
  });

  it('keeps the language of a fenced block, and reads an indented one', () => {
    expect(parseMarkdown('```ts\nlet a;\n```')[0]).toEqual({ t: 'code', lang: 'ts', text: 'let a;' });
    expect(parseMarkdown('    plain')[0]).toEqual({ t: 'code', lang: '', text: 'plain' });
  });

  it('reads quotes, rules, nested lists and task items', () => {
    expect(parseMarkdown('> q')[0]?.t).toBe('quote');
    expect(parseMarkdown('---')[0]?.t).toBe('hr');
    const list = parseMarkdown('3. a\n   - b\n4. c')[0] as Extract<MdBlock, { t: 'list' }>;
    expect(list).toMatchObject({ ordered: true, start: 3 });
    expect(list.items[0]?.children[1]?.t).toBe('list');
    const tasks = parseMarkdown('- [x] done\n- [ ] todo\n- plain')[0] as Extract<MdBlock, { t: 'list' }>;
    expect(tasks.items.map((i) => i.checked)).toEqual([true, false, null]);
  });

  it('reads a table with its alignment', () => {
    const t = parseMarkdown('| a | b |\n|:-:|--:|\n| 1 | 2 |')[0] as Extract<MdBlock, { t: 'table' }>;
    expect(t.align).toEqual(['center', 'right']);
    expect(t.head).toHaveLength(2);
    expect(t.rows).toHaveLength(1);
  });

  it('shows raw HTML as text, in a block or inline', () => {
    const blocks = parseMarkdown('<script>alert(1)</script>\n\nhi <img src=x onerror=alert(1)> there <b>x</b>');
    expect(blocks[0]).toEqual({ t: 'paragraph', children: [{ t: 'text', text: '<script>alert(1)</script>' }] });
    const inl = walk(firstInlines('hi <img src=x onerror=alert(1)> <iframe src=//x></iframe>'));
    expect(inl.every((n) => n.t === 'text')).toBe(true);
    expect(plainText(parseMarkdown('<iframe src=x></iframe>'), 100)).toBe('<iframe src=x></iframe>');
  });

  it('keeps only absolute http and https links', () => {
    const link = (md: string) => walk(firstInlines(md)).find((n) => n.t === 'link');
    expect(link('[a](https://x.test/p?q=1)')).toMatchObject({ href: 'https://x.test/p?q=1' });
    expect(link('<http://x.test>')).toMatchObject({ href: 'http://x.test/' });
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,hi',
      'vbscript:x',
      '/relative',
      'page.md',
      '//evil.test',
      '%20javascript:alert(1)',
      '<javascript:alert(1)>',
    ]) {
      expect(link(`[t](${bad.startsWith('<') ? bad : `<${bad}>`})`), bad).toBeUndefined();
    }
    expect(plainText(parseMarkdown('[text](javascript:alert(1))'), 50)).toBe('text');
  });

  it('refuses hrefs with whitespace or control characters', () => {
    expect(safeHref('java\tscript:alert(1)')).toBeNull();
    expect(safeHref(' https://x.test')).toBeNull();
    expect(safeHref('https://x.test/a b')).toBeNull();
    expect(safeHref('java\u0000script:x')).toBeNull();
    expect(safeHref('https://x.test')).toBe('https://x.test/');
  });

  it('applies the same rule to reference links and autolinks', () => {
    const md = '[good][a] [bad][b] [x][c]\n\n[a]: https://ok.test\n[b]: javascript:alert(1)\n[c]: /rel';
    const links = walk(firstInlines(md)).filter((n) => n.t === 'link');
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ href: 'https://ok.test/' });
    expect(walk(firstInlines('see https://auto.test now')).some((n) => n.t === 'link')).toBe(true);
  });

  it('reads a document of only a list or quote marker as that empty list or quote, not as code', () => {
    expect(parseMarkdown('*')).toEqual([
      { t: 'list', ordered: false, start: 1, items: [{ checked: null, children: [] }] },
    ]);
    expect(parseMarkdown('1.')).toEqual([
      { t: 'list', ordered: true, start: 1, items: [{ checked: null, children: [] }] },
    ]);
    expect(parseMarkdown('>')).toEqual([{ t: 'quote', children: [] }]);
  });

  it('shows an email, or `www.` with no name after it, as the text it is', () => {
    for (const md of [
      'mail a@b.co now',
      'mailto:a@b.co',
      'type www. then',
      'www.',
      'www.~ x',
      'www._',
      'see www.* x',
    ]) {
      const inlines = walk(firstInlines(md));
      expect(
        inlines.every((n) => n.t === 'text'),
        md,
      ).toBe(true);
      expect(inlines.map((n) => (n.t === 'text' ? n.text : '')).join(''), md).toBe(md);
    }
  });

  it('keeps absolute images and shows any other as its alt text', () => {
    expect(walk(firstInlines('![cat](https://x.test/c.png)'))[0]).toEqual({
      t: 'image',
      src: 'https://x.test/c.png',
      alt: 'cat',
    });
    for (const src of ['/a.png', 'a.png', 'javascript:x', 'data:image/png;base64,AA', '//x.test/a.png']) {
      expect(walk(firstInlines(`![alt](<${src}>)`)), src).toEqual([{ t: 'text', text: 'alt' }]);
    }
    const ref = walk(firstInlines('![r][i]\n\n[i]: /local.png'));
    expect(ref).toEqual([{ t: 'text', text: 'r' }]);
  });

  it('cuts text over MAX_DOC before parsing', () => {
    const blocks = parseMarkdown(`${'a'.repeat(MAX_DOC)}TAIL`);
    expect(plainText(blocks, MAX_DOC + 10).endsWith('TAIL')).toBe(false);
  });

  it('caps nesting depth', () => {
    const depth = (b: MdBlock, d = 1): number =>
      b.t === 'quote' ? Math.max(d, ...b.children.map((c) => depth(c, d + 1))) : d;
    const blocks = parseMarkdown(`${'>'.repeat(500)} deep`);
    expect(Math.max(...blocks.map((b) => depth(b)))).toBeLessThanOrEqual(22);
  });

  it('caps the number of nodes', () => {
    const blocks = parseMarkdown('x\n\n'.repeat(60_000));
    expect(blocks.length).toBeLessThanOrEqual(MAX_NODES);
    expect(blocks.length).toBeGreaterThan(0);
  });
});

describe('the words of a document', () => {
  it('drops the markup, flattens lines and cuts at max', () => {
    const blocks = parseMarkdown(
      '# Title\n\nSome **bold** and [a link](https://x.test).\n\n- one\n- two\n\n![pic](https://x.test/p.png)',
    );
    expect(plainText(blocks, 1000)).toBe('Title Some bold and a link. one two pic');
    expect(plainText(blocks, 5)).toBe('Title');
  });

  it('includes table cells and code', () => {
    expect(plainText(parseMarkdown('| a | b |\n|-|-|\n| 1 | 2 |\n\n```\nx = 1\n```'), 100)).toBe('a b 1 2 x = 1');
  });
});

/** A brief of the kind Claude writes: deep lists, tables, code full of the characters the bounds count, long prose. */
const BRIEF = [
  '# Launch brief',
  '',
  `${'This paragraph is a long line of ordinary prose with **bold**, _emphasis_, ~~struck~~ words and [a link](https://x.test). '.repeat(40)}`,
  '',
  '- one',
  '  - two',
  '    - three',
  '      - four',
  '        - five',
  '          - six **deep**',
  '1. first',
  '   1. nested',
  '      > quoted inside',
  '',
  '> A quote',
  '> > nested **quote**',
  '',
  '| a | b |',
  '|:-|-:|',
  ...Array.from({ length: 60 }, (_, i) => `| **row ${i}** | [link](https://x.test/${i}) |`),
  '',
  '```text',
  '>>>>>>>>>>>>>>>>>>>>>>>> ********************* ~~~~ [[[[ ]]]] ____',
  ...Array.from({ length: 200 }, () => 'int **argv; a[i] = b[j] * c; x_y_z ~ ** __ >>> > > > > > > > > > > >'),
  '```',
  '',
  '- [x] done',
  '- [ ] todo',
  '',
  '    indented code with *stars*',
  '',
  'Last line.',
].join('\n');

describe('bounding hostile Markdown', () => {
  it('leaves an ordinary document exactly as it was', () => {
    expect(boundMarkdown(BRIEF)).toBe(BRIEF);
  });

  it('keeps a long paragraph of punctuated prose as one paragraph', () => {
    const line = 'Well, it’s (mostly) done: the “first” part; the second — maybe? Yes! #3, 50% & $4 / 2 = 2.';
    const text = Array.from({ length: 300 }, (_, i) => `${line} ${i}`).join('\n');
    expect(text.length).toBeGreaterThan(17_000);
    expect(boundMarkdown(text)).toBe(text);
    expect(parseMarkdown(text)).toHaveLength(1);
  });

  it('finds the paragraphs through micromark’s flow tokenizer, which is private, so an update can’t quietly lose it', () => {
    const events = parseEvents({ extensions: [gfm()] })
      .document()
      .write(preprocess()('> a', undefined, true));
    expect(events.some(([, token]) => token._tokenizer !== undefined)).toBe(true);
    // Without it a costly paragraph would reach the parser whole.
    const costly = '*a'.repeat(50_000);
    expect(boundMarkdown(costly)).not.toBe(costly);
  });

  it('shows what is left as written once the time to parse is spent', () => {
    const text = Array.from({ length: 4000 }, (_, i) => `Line *${i}*\n`).join('\n');
    const blocks = parseMarkdown(text, 0);
    const last = blocks.at(-1);
    expect(blocks.at(-2)).toEqual({
      t: 'paragraph',
      children: [{ t: 'em', children: [{ t: 'text', text: REST_NOTE }] }],
    });
    expect(blocks[0]).toEqual({
      t: 'paragraph',
      children: [
        { t: 'text', text: 'Line ' },
        { t: 'em', children: [{ t: 'text', text: '0' }] },
      ],
    });
    expect(last?.t).toBe('code');
    expect(text.endsWith(last?.t === 'code' ? last.text : '-')).toBe(true);
    expect(blocks.length).toBeLessThan(1000);
  });

  it('opens a 200 KB document of ordinary prose quickly', () => {
    const para = `${'An ordinary sentence with a **bold** word, a [link](https://x.test) and `code`. '.repeat(8)}\n\n`;
    const doc = para.repeat(Math.ceil(MAX_DOC / para.length)).slice(0, MAX_DOC);
    // Bounding leaves it alone however long it takes: a busy machine would spend the time limit before the end.
    expect(boundMarkdown(doc, Number.POSITIVE_INFINITY)).toBe(doc);
    expect(cpuTime(() => parseMarkdown(doc))).toBeLessThan(1500);
  });

  it('shows a code block verbatim, even past the bounds', () => {
    const code = `${'*a[b] '.repeat(400)}\n${'>'.repeat(30)} x`;
    const blocks = parseMarkdown(`Text\n\n\`\`\`\n${code}\n\`\`\`\n\nAfter *a*`);
    expect(blocks[1]).toEqual({ t: 'code', lang: '', text: code });
    expect(walk((blocks[2] as Extract<MdBlock, { t: 'paragraph' }>).children).some((n) => n.t === 'em')).toBe(true);
  });

  it('turns the markers past the cap into text', () => {
    const blocks = parseMarkdown(`${'> '.repeat(40)}deep`);
    expect(plainText(blocks, 1000)).toBe(`${'> '.repeat(32)}deep`);
  });

  it('cuts a paragraph too costly to parse into pieces, and leaves the rest of the document alone', () => {
    // With no time limit: the cutting is bounded by its own budget of characters, not by time, so this is the same on any
    // machine, where with the default a busy one would run out of time first and show most of it as written.
    const blocks = parseMarkdown(`# Title\n\n${'*a* '.repeat(50_000)}`, Number.POSITIVE_INFINITY);
    expect(blocks[0]).toMatchObject({ t: 'heading', depth: 1 });
    expect(blocks.length).toBeGreaterThan(100);
    expect(blocks.slice(1).every((b) => b.t === 'paragraph')).toBe(true);
    const ems = blocks.flatMap((b) => (b.t === 'paragraph' ? walk(b.children) : [])).filter((n) => n.t === 'em');
    // Pieces keep their emphasis, up to the tree's node cap.
    expect(ems.length).toBeGreaterThan(5000);
  });

  it('shows the text as it was written when the parser fails', () => {
    parser.fail = true;
    try {
      expect(parseMarkdown('# Title\n\n*text*')).toEqual([{ t: 'code', lang: '', text: '# Title\n\n*text*' }]);
    } finally {
      parser.fail = false;
    }
  });
});

describe('parseMarkdownSpans: the blocks with where each is in the source', () => {
  it('gives each top-level block its exact text, definitions and raw HTML included', () => {
    const source = '# Head\n\nText[^1] and [ref].\n\n<div>raw</div>\n\n[ref]: https://example.com/\n[^1]: Note.\n';
    const spans = parseMarkdownSpans(source);
    expect(spans?.map((s) => source.slice(s.from, s.to))).toEqual([
      '# Head',
      'Text[^1] and [ref].',
      '<div>raw</div>',
      '[ref]: https://example.com/',
      '[^1]: Note.',
    ]);
    expect(spans?.map((s) => s.blocks.length)).toEqual([1, 1, 1, 0, 0]);
  });

  it('resolves a reference defined in another part of a long document', () => {
    const filler = Array.from({ length: 200 }, (_, i) => `Paragraph ${i} of filler text.`).join('\n\n');
    const source = `See [the site][s].\n\n${filler}\n\n[s]: https://example.com/s\n`;
    const [first] = parseMarkdownSpans(source) ?? [];
    expect(first?.blocks[0]).toMatchObject({
      children: [{ t: 'text' }, { t: 'piece', md: '[the site][s]', kind: 'ref' }, { t: 'text' }],
    });
  });

  it('reads a text starting with a byte-order mark, the mark before its first block', () => {
    const source = `${String.fromCharCode(0xfeff)}Notes\n\nNext\n`;
    const spans = parseMarkdownSpans(source);
    expect(spans?.map((s) => source.slice(s.from, s.to))).toEqual(['Notes', 'Next']);
  });

  it('gives nothing for text it could not read as written', () => {
    expect(parseMarkdownSpans(`${'> '.repeat(12)}deep`)).toBeNull();
    expect(parseMarkdownSpans('x'.repeat(200_001))).toBeNull();
  });

  it('reads a document of more parts than are shown at once whole, but not one block of that many', () => {
    const list = (n: number) => '- *a* **b** `c`\n'.repeat(n);
    const sections = Array.from({ length: 12 }, (_, i) => `## Part ${i}\n\n${list(500)}\n`).join('');
    const spans = parseMarkdownSpans(sections, 60_000) ?? [];
    expect(spans).toHaveLength(24);
    expect(JSON.stringify(spans).match(/"t":/g)?.length).toBeGreaterThan(MAX_NODES);
    expect(parseForEditor(sections, 60_000)).toHaveLength(24);
    expect(parseMarkdownSpans(list(6000), 60_000)).toBeNull();
  });

  it('shows a document of that many parts to its end', () => {
    const blocks = parseDocument(`${'- *a* **b** `c`\n'.repeat(4000)}\nThe end.\n`, 60_000);
    expect(blocks.at(-1)).toEqual({ t: 'paragraph', children: [{ t: 'text', text: 'The end.' }] });
  });

  it('gives the offsets of a text whose lines end in a carriage return alone, or some of them, in the text itself', () => {
    const text = '# One\r\rTwo\nlines\r\r\n- a\r- b\r';
    const spans = parseMarkdownSpans(text) ?? [];
    expect(spans.map((s) => text.slice(s.from, s.to))).toEqual(['# One', 'Two\nlines', '- a\r- b']);
  });

  it('gives the offsets of a text whose lines end CR LF, or some of them, in the text itself', () => {
    const text = '# One\r\n\r\nTwo\nlines\r\n\r\n- a\r\n- b\r\n';
    const spans = parseMarkdownSpans(text) ?? [];
    expect(spans.map((s) => text.slice(s.from, s.to))).toEqual(['# One', 'Two\nlines', '- a\r\n- b']);
    expect(spans.map((s) => s.node.type)).toEqual(['heading', 'paragraph', 'list']);
    expect(parseMarkdownSpans(`\ufeff${text}`)?.map((s) => s.from)).toEqual(spans.map((s) => s.from + 1));
  });

  it.each([
    '[ref]: https://e.com\nSetext\n===\n\nPara.\n',
    '[r]: /x\nSetext\n---\n',
    '[r]: /x\n[s]: /y\nH\n===\n',
    '[r]:\n/x\nH\n=\n',
  ])('gives nothing when the parser’s blocks overlap, as a definition before a setext heading: %j', (source) => {
    expect(parseMarkdownSpans(source)).toBeNull();
  });

  it('gives spans in order, apart, with only blank space between them', () => {
    const source = '[ref]: https://e.com\nPara text.\n\n- a\n\n> q\n';
    const spans = parseMarkdownSpans(source) ?? [];
    let at = 0;
    for (const span of spans) {
      expect(source.slice(at, span.from).trim()).toBe('');
      expect(span.to).toBeGreaterThan(span.from);
      at = span.to;
    }
    expect(source.slice(at).trim()).toBe('');
  });
});

describe('a block that is exactly an empty HTML comment', () => {
  it('is drawn as nothing: it is how the editor keeps two blocks apart', () => {
    expect(parseMarkdown('- a\n\n<!-- -->\n\n- b')).toEqual([
      {
        t: 'list',
        ordered: false,
        start: 1,
        items: [{ checked: null, children: [{ t: 'paragraph', children: [{ t: 'text', text: 'a' }] }] }],
      },
      {
        t: 'list',
        ordered: false,
        start: 1,
        items: [{ checked: null, children: [{ t: 'paragraph', children: [{ t: 'text', text: 'b' }] }] }],
      },
    ]);
  });

  it.each(['<!-- note -->', '<!---->', '<!--  -->', '<!-- -->x', '<div></div>'])(
    'but any other raw HTML is shown as text: %j',
    (html) => {
      expect(parseMarkdown(html)).toEqual([{ t: 'paragraph', children: [{ t: 'text', text: html }] }]);
    },
  );
});
