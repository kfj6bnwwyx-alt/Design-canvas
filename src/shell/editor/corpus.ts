// Markdown documents for the editor's round-trip tests: what people write, what Claude writes, and what the editor
// can't show formatted and must keep as written.

export const CORPUS: Record<string, string> = {
  empty: '',
  blank: '\n\n',
  plain: 'One paragraph.\n',
  paragraphs: 'First paragraph,\nwrapped by hand.\n\nSecond one.\n',
  headings: '# One\n\n## Two ##\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six\n',
  setext: 'Title\n=====\n\nSub\n---\n\ntext\n',
  marks: 'Some **bold**, *italic*, _also italic_, __also bold__, ~~struck~~ and `code`.\n',
  nested: 'A ***both*** and **bold *with italic* inside** and *italic **with bold** inside*.\n',
  links: 'A [link](https://example.com/a?b=c#d), an <https://example.com> and https://example.org bare.\n',
  linkMarks: 'A [**bold link**](https://example.com/) and [`code link`](https://example.com/x).\n',
  parenLink: '[wiki](https://en.wikipedia.org/wiki/Foo_(bar))\n',
  images: 'An image ![alt text](https://example.com/a.png) inline.\n\n![](https://example.com/b.png)\n',
  relativeImage: 'A relative ![picture](./local.png) here.\n',
  hardBreaks: 'Line one  \nline two\\\nline three\n',
  escapes: 'Not \\*emphasis\\*, not \\[a link\\], 1\\. not a list, \\# not a heading.\n',
  entities: 'AT&amp;T &copy; &#169; & plain.\n',
  bullets: '- one\n- two\n- three\n',
  starBullets: '* one\n* two\n',
  plusBullets: '+ one\n+ two\n',
  ordered: '1. one\n2. two\n3. three\n',
  orderedStart: '3. three\n4. four\n',
  orderedParen: '1) one\n2) two\n',
  nestedLists: '- one\n  - one a\n  - one b\n- two\n  1. two one\n  2. two two\n',
  looseList: '- one\n\n- two\n\n  more of two\n',
  adjacentLists: '- a\n- b\n\n* c\n* d\n',
  tasks: '- [ ] to do\n- [x] done\n- [ ] later\n',
  mixedTasks: '- [ ] a task\n- not a task\n',
  mixedNested: '- plain\n  - [x] done\n  - plain\n- [ ] a task\n  1. [ ] numbered\n  2. plain\n',
  orderedTasks: '1. [ ] numbered task\n',
  relativeLinks: 'See [the plan](plan.md), [plan.md](plan.md), [up](../README.md "t") and [here](#here).\n',
  emptyItem: '- \n- b\n',
  quote: '> Quoted\n> over two lines\n\n> Another\n>\n> with two paragraphs\n',
  nestedQuote: '> outer\n>\n> > inner\n',
  quoteWithList: '> - a\n> - b\n',
  code: '```js\nconst a = 1;\n```\n\n~~~\ntilde fence\n~~~\n',
  codeWithFence: '````\n```\ninner fence\n```\n````\n',
  indentedCode: 'Para\n\n    indented code\n    more\n',
  codeMeta: '```js title="x.js"\ncode\n```\n',
  emptyCode: '```\n```\n',
  rules: 'a\n\n---\n\nb\n\n***\n\nc\n\n___\n',
  table: '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n',
  alignedTable: '| Left | Middle | Right |\n|:-----|:------:|------:|\n| a | b | c |\n',
  tableMarks:
    '| Name | Note |\n| --- | --- |\n| **bold** | a \\| pipe and `co\\|de` |\n| [link](https://example.com/) | ![i](https://example.com/i.png) |\n',
  shortRow: '| a | b | c |\n| - | - | - |\n| 1 |\n',
  html: 'Before\n\n<div class="x">\n  <p>raw</p>\n</div>\n\nAfter\n',
  inlineHtml: 'Some <b>inline</b> HTML.\n',
  script: '<script>alert(1)</script>\n\n<img src="x" onerror="alert(2)">\n',
  footnotes: 'Text with a note[^1].\n\n[^1]: The note itself.\n',
  references:
    'A [ref link][ref] and [another].\n\n[ref]: https://example.com/ref\n[another]: https://example.com/another "Title"\n',
  unsafeLink: '[click](javascript:alert(1)) and [data](data:text/html,x)\n',
  titledLink: '[titled](https://example.com/ "A title")\n',
  autolinkEmail: 'Write to someone@example.com today.\n',
  wwwAlone: 'Type www. and a name.\n',
  trailingSpace: 'ends with spaces   \n',
  noTrailingNewline: '# Title\n\nNo newline at the end',
  crowded: '# Head\nPara right under\n- list right under\n> quote right under\n',
  unicode: '# Ünïcödé\n\nEmoji 🙂, CJK 漢字, RTL שלום.\n',
  claude:
    '## Steps\n\n1. **Cart**: the person reviews items.\n2. **Pay**: card or wallet.\n   - Errors show inline.\n3. **Done**\n\n## Open questions\n\n- [ ] Guest checkout?\n- [x] Saved cards\n\n| Step | Screen |\n| --- | --- |\n| Cart | `/cart` |\n',
};

/** Pieces of a line kept as written that could be dragged anywhere: some a table cell can't hold, some that would clash. */
export const REFS: Record<string, string>[] = [
  { md: '[^1]', kind: 'note', def: '[^1]: x' },
  { md: '[ref]', kind: 'short', def: '[ref]: x' },
  { md: '[text][ref]', kind: 'ref', def: '[ref]: x' },
  { md: '[ref][]', kind: 'ref', def: '[ref]: x' },
  { md: '![i][ref]', kind: 'ref', def: '[ref]: x' },
  { md: '![ref]', kind: 'short', def: '[ref]: x' },
  { md: '[x]', kind: 'short', def: '[x]: x' },
  { md: '[a|b][ref]', kind: 'ref', def: '[ref]: x' },
  { md: '[a`b][ref]', kind: 'ref', def: '[ref]: x' },
  { md: '[*a **b* `c`](https://e.com "t")', kind: 'titled' },
  { md: '[a](<https://e.com/(x>  \'a "t"\' )', kind: 'titled' },
  { md: '![i](https://e.com/i.png "a | b")', kind: 'titled' },
  { md: '[a.md](a.md)', kind: 'link' },
  { md: '[*a* `b`](../c.md#d)', kind: 'link' },
  { md: '[j](javascript:a(1))', kind: 'link' },
  { md: '[a|b](mailto:a@b.co "t")', kind: 'link' },
  { md: '![i](./i.png)', kind: 'image' },
];

/** A text with every line ending as CR LF. */
export const crlf = (md: string): string => md.replace(/\r?\n/g, '\r\n');

/** A text with every line ending as a carriage return alone, as an old Mac file has them. */
export const cr = (md: string): string => md.replace(/\r?\n/g, '\r');

/** A text with every line ending as LF, whatever it had. */
export const lfOnly = (md: string): string => md.replace(/\r\n?/g, '\n');

/** A text whose line endings are each CR LF (about seven in ten, from `draw`'s numbers between 0 and 1) or LF. */
export const mixedEnds = (md: string, draw: () => number): string =>
  md.replace(/\r?\n/g, () => (draw() < 0.7 ? '\r\n' : '\n'));

/** A text whose line endings are each any of the three, but never LF straight after CR: that would be one CR LF. */
export function anyEnds(md: string, draw: () => number): string {
  let out = '';
  for (const [i, line] of md.split(/\r?\n/).entries()) {
    const bare = out.endsWith('\r') ? '\r\n' : '\n';
    out += (i ? (draw() < 0.6 ? '\r' : draw() < 0.5 ? '\r\n' : bare) : '') + line;
  }
  return out;
}
