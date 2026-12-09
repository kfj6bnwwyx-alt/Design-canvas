import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { parse as parseEvents, preprocess } from 'micromark';
import { gfm } from 'micromark-extension-gfm';
import { describe, expect, it, vi } from 'vitest';
import { cpuTime } from '../../scripts/cpuTime.ts';
import { MAX_DOC } from './docs.ts';
import {
  blocksOfTree,
  boundMarkdown,
  MAX_NODES,
  type MdBlock,
  type MdInline,
  PARSE_BUDGET,
  parseMarkdown,
  parseMarkdownSpans,
  REST_NOTE,
  safeHref,
} from './markdown.ts';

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
      return inlineWords(n.children);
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

const upTo = (unit: (i: number) => string, size: number) => {
  let text = '';
  for (let i = 0; text.length < size; i++) text += unit(i);
  return text.slice(0, text.lastIndexOf('\n\n', size) + 1);
};

/** Ordinary documents, the project's own and made ones up to MAX_DOC, which must parse as the parser alone reads them. */
function ordinary(): [string, string][] {
  const root = join(__dirname, '../..');
  const fixtures = join(root, 'fixtures/published/canvas/docs');
  const files = [
    ...['README.md', 'SPEC.md', 'CLAUDE.md', 'docs/gaps.md'].map((f) => join(root, f)),
    ...readdirSync(fixtures)
      .filter((f) => f.endsWith('.md'))
      .map((f) => join(fixtures, f)),
  ];
  const section = (i: number) =>
    `## ${i}\n\nA paragraph about part ${i}, on two lines\nthat carries on here.\n\n- a ${i}\n- b\n  - c\n- d\n\n`;
  const lazy = (i: number) => `> A quote ${i} with *emphasis*\ncarried on lazily, without its marker,\n> and back.\n\n`;
  const change = (i: number) =>
    `## 1.${i}.0\n\n- Fixed \`parse()\` when [the file](https://x.test/${i}) is empty (#${i}).\n- Added **bold** options, see _notes_.\n  - Nested detail ${i}.\n\n`;
  const links = (i: number) =>
    `See [docs](https://x.test/a/${i}), [more](https://x.test/b), \`code ${i}\`, \`x.y()\` and <https://x.test/${i}>.\n\n`;
  const prose = 'Well, it’s (mostly) done: the “first” part; the second — maybe? Yes! #3, 50% & $4 / 2 = 2.';
  return [
    ...files.map((f): [string, string] => [f, readFileSync(f, 'utf8')]),
    ['sections, 53 KB', upTo(section, 53_000)],
    ['sections, 200 KB', upTo(section, MAX_DOC)],
    ['sections, CRLF', upTo(section, MAX_DOC - 30_000).replace(/\n/g, '\r\n')],
    ['sections, CR', upTo(section, MAX_DOC).replace(/\n/g, '\r')],
    ['lazy quotes, 40 KB', upTo(lazy, 40_000)],
    ['changelog, 150 KB', upTo(change, 150_000)],
    ['2,000 short sections', Array.from({ length: 2000 }, (_, i) => `# Part ${i}\n\nShort text ${i}.\n`).join('\n')],
    ['links and code, 200 KB', upTo(links, MAX_DOC)],
    ['punctuated prose', Array.from({ length: 300 }, (_, i) => `${prose} ${i}`).join('\n')],
    // What reaches from one part of a document to another.
    [
      'definitions and footnotes far from their use',
      `See [the guide][Guide], [it] and a note[^n].\n\n${upTo(section, 30_000)}[guide]: https://x.test/g\n[It]: https://x.test/i\n\n[^n]: The note.\n`,
    ],
    [
      'a long fenced block with blank lines',
      `Intro\n\n\`\`\`md\n${upTo((i) => `Line ${i}\n\n- not a list ${i}\n\n`, 20_000)}\`\`\`\n\nAfter.\n`,
    ],
    ['a long HTML comment', `Intro\n\n<!--\n${upTo((i) => `Line ${i}\n\n`, 20_000)}-->\n\nAfter.\n`],
    [
      'definitions in a quote and a list, and labels that fold',
      `See [inq], [inl], [Straße], [two   words] and a note[^q].\n\n${upTo(section, 30_000)}> [inq]: https://x.test/q\n\n- [inl]: https://x.test/l\n\n[STRASSE]: https://x.test/s\n[Two\nWords]: https://x.test/w\n\n> [^q]: A note in a quote.\n\n${upTo(section, 10_000)}Again [inq], [inl], [straße], [TWO WORDS].\n`,
    ],
    ['a long loose list', upTo((i) => `- Item ${i}\n\n  More about item ${i}.\n\n`, 30_000)],
    ['a long numbered list', upTo((i) => `${i + 1}. Step ${i}\n\n`, 30_000)],
  ];
}

describe('bounding hostile Markdown', () => {
  // Each of these crashed the parser or held the page for seconds or minutes before it was bounded.
  const hostile: [string, string][] = [
    ['10,000 quote markers', '>'.repeat(10_000)],
    ['3,000 list markers', '- '.repeat(3000)],
    ['3,000 plus markers', '+ '.repeat(3000)],
    ['3,000 ordered markers', '1. '.repeat(3000)],
    ['mixed markers', '> - '.repeat(2500)],
    ['99,000 emphasis openers', '*a'.repeat(99_000)],
    ['emphasis over many lines', `${'*a'.repeat(100)}\n`.repeat(990)],
    ['strikethrough', '~a'.repeat(99_000)],
    ['closers alone', 'a* '.repeat(66_000)],
    ['brackets', '[a]'.repeat(66_000)],
    ['open then close brackets', `${'['.repeat(99_000)}${']'.repeat(99_000)}`],
    ['lazy quote lines', `>${' a\n'.repeat(66_000)}`],
    ['quote and lazy lines in turn', '> a\na\n'.repeat(33_000)],
    ['lazy list lines', `- a\n${'a\n'.repeat(99_000)}`],
    ['lists nested by indentation', Array.from({ length: 450 }, (_, i) => `${' '.repeat(i * 2)}- x`).join('\n')],
    ['setext underlines', 'a\n=\n'.repeat(50_000)],
    ['quotes each closed by a blank line', '>\n\n'.repeat(66_000)],
    ['nested items closed after a blank line', '- a\n  - b\n\n'.repeat(16_000)],
    ['items each closed by a rule', '- a\n---\n'.repeat(25_000)],
    ['items each closed by a quote', '- a\n> b\n'.repeat(25_000)],
    ['escapes in one paragraph', 'ab\\.cd '.repeat(28_000)],
    // A new item beside the last one, where the last one held a quote or more items.
    ['an item, a quote and an item on each line', '- > - x\n'.repeat(20_000)],
    ['a quote, an item and a quote on each line', '> - > x\n'.repeat(20_000)],
    ['five containers on each line', '> - > - > 1. > * x\n'.repeat(10_000)],
  ];

  for (const [name, text] of hostile) {
    it(`parses ${name} without throwing, within the time budget`, () => {
      let blocks: MdBlock[] = [];
      const ms = cpuTime(() => {
        blocks = parseMarkdown(text);
      });
      // The block passes stop at the budget; the parse after them and the inline text take the rest: about 0.4 s alone.
      // What this guards against took 40 s and more.
      expect(ms).toBeLessThan(PARSE_BUDGET + 2500);
      expect(blocks.length).toBeGreaterThan(0);
      // The CPU time is the guard; the timeout by the clock is only a backstop, as a busy machine is slow by the clock.
    }, 120_000);
  }

  it('leaves an ordinary document exactly as it was', () => {
    expect(boundMarkdown(BRIEF)).toBe(BRIEF);
  });

  it('parses ordinary documents, large ones too, to the same tree as the parser alone', () => {
    for (const [name, text] of ordinary()) {
      expect(text.length, name).toBeLessThanOrEqual(MAX_DOC);
      // Line ends are read as \n, whichever were written.
      const plain = fromMarkdown(text.replace(/\r\n?/g, '\n'), {
        extensions: [gfm()],
        mdastExtensions: [gfmFromMarkdown()],
      });
      // With no time limit: this is about the tree, and a busy machine would spend a large one's budget.
      expect(parseMarkdown(text, Number.POSITIVE_INFINITY), name).toEqual(blocksOfTree(plain));
    }
    // About 10 s on a quiet machine, and several times that beside other work.
  }, 300_000);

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
  }, 60_000);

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

  it('never throws or stalls on text made of the characters that drive the parser', () => {
    // A fixed seed, so a failure here can be run again.
    let seed = 0x2545f491;
    const random = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 0x1_0000_0000;
    };
    const pieces = [
      '>',
      '-',
      '*',
      '_',
      '~',
      '[',
      ']',
      '(',
      ')',
      '`',
      '<',
      '|',
      '#',
      '+',
      '1.',
      ' ',
      '\t',
      '\n',
      'a',
      '```',
      '    ',
    ];
    let slowest = 0;
    for (let n = 0; n < 300; n++) {
      const size = 1 + Math.floor(random() * 20_000);
      // Most inputs repeat a short pattern, which is what the slow cases look like; the rest are noise.
      const unit = Array.from(
        { length: 1 + Math.floor(random() * 6) },
        () => pieces[Math.floor(random() * pieces.length)],
      );
      const text =
        n % 3 === 0
          ? Array.from({ length: size }, () => pieces[Math.floor(random() * pieces.length)])
              .join('')
              .slice(0, size)
          : unit
              .join('')
              .repeat(Math.ceil(size / unit.join('').length))
              .slice(0, size);
      const ms = cpuTime(() => parseMarkdown(text));
      slowest = Math.max(slowest, ms);
      expect(ms, JSON.stringify(text.slice(0, 80))).toBeLessThan(1500);
    }
    console.info(`slowest of 300 generated inputs: ${slowest.toFixed(0)} ms`);
  }, 300_000);

  it('never stalls on a document of container lines repeated to 200 KB', () => {
    let seed = 0x1b873593;
    const random = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 0x1_0000_0000;
    };
    const pick = <T>(from: T[]) => from[Math.floor(random() * from.length)] as T;
    const markers = ['> ', '- ', '* ', '+ ', '1. ', '2) ', '  ', '    ', '>', '-\t'];
    const contents = ['x', '', '***', '===', '---', '```', 'a *b', '[x]', '| a |', '<div>'];
    const line = () =>
      Array.from({ length: 1 + Math.floor(random() * 8) }, () => pick(markers)).join('') + pick(contents);
    let slowest = 0;
    for (let n = 0; n < 24; n++) {
      // One line repeated, or two or three in turn, sometimes with blank lines between.
      const unit = `${Array.from({ length: 1 + Math.floor(random() * 3) }, line).join('\n')}\n${random() < 0.3 ? '\n' : ''}`;
      const size = 150_000 + Math.floor(random() * 50_000);
      const text = unit.repeat(Math.ceil(size / unit.length)).slice(0, size);
      const ms = cpuTime(() => parseMarkdown(text));
      slowest = Math.max(slowest, ms);
      expect(ms, JSON.stringify(unit)).toBeLessThan(PARSE_BUDGET + 1000);
    }
    console.info(`slowest of 24 container documents: ${slowest.toFixed(0)} ms`);
  }, 300_000);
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
      children: [{ t: 'text' }, { t: 'link', href: 'https://example.com/s' }, { t: 'text' }],
    });
  });

  it('reads a text starting with a byte-order mark, the mark before its first block', () => {
    const source = `${String.fromCharCode(0xfeff)}Notes\n\nNext\n`;
    const spans = parseMarkdownSpans(source);
    expect(spans?.map((s) => source.slice(s.from, s.to))).toEqual(['Notes', 'Next']);
  });

  it('gives nothing for text it could not read as written', () => {
    expect(parseMarkdownSpans('a\r\nb')).toBeNull();
    expect(parseMarkdownSpans(`${'> '.repeat(12)}deep`)).toBeNull();
    expect(parseMarkdownSpans('x'.repeat(200_001))).toBeNull();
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
