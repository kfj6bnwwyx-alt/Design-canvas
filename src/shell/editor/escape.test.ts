import { describe, expect, it } from 'vitest';
import { type MdInline, parseMarkdown } from '../../shared/markdown.ts';
import { codeSpan, destination, escapeLineStart, escapeText } from './escape.ts';

/** The text a paragraph of this Markdown reads as. */
function readsAs(md: string): string {
  const [block, ...rest] = parseMarkdown(md);
  if (!block || rest.length || block.t !== 'paragraph')
    return `not one paragraph: ${JSON.stringify(parseMarkdown(md))}`;
  const flat = (nodes: MdInline[]): string =>
    nodes.map((n) => (n.t === 'text' || n.t === 'code' ? n.text : 'children' in n ? flat(n.children) : '?')).join('');
  if (block.children.some((n) => n.t !== 'text')) return `not text: ${JSON.stringify(block.children)}`;
  return flat(block.children);
}

describe('escaping text for Markdown', () => {
  const texts = [
    'plain words',
    'a *star* and **two**',
    'under_scored_name and _emphasis_',
    '`code` and ``more``',
    '[not a link](/somewhere)',
    '![not an image](a.png)',
    '<script>alert(1)</script>',
    '<b>bold?</b>',
    'an &amp; entity &#169; and & alone',
    'a ~strike~ and ~~another~~',
    'back\\slash at the end\\',
    'C# and F#',
    'snake_case_word',
    '_leading and trailing_',
    'trailing star*',
    '1) not a list',
    '2. not a list either',
    '# not a heading',
    '> not a quote',
    '- not a bullet',
    '+ nor this',
    '* nor this',
    '=== not an underline',
    '--- not a rule',
    'pipes | in | text',
    '\\* already escaped looking',
    'emoji 🙂 and ünïcödé_wörds',
  ];

  for (const text of texts) {
    it(`keeps ${JSON.stringify(text)}`, () => {
      expect(readsAs(escapeText(text, true, 'flow'))).toBe(text);
    });
  }

  it('keeps line breaks in a paragraph, escaping each line start', () => {
    const text = 'first\n# second\n- third\n1. fourth';
    expect(readsAs(escapeText(text, true, 'flow'))).toBe(text);
  });

  it('drops spaces before a line break, which would make a hard break, and blank lines, which would end it', () => {
    expect(escapeText('a  \nb', true, 'flow')).toBe('a\nb');
    expect(escapeText('a\n\n\nb', true, 'flow')).toBe('a\nb');
  });

  it('writes an address in text as a link that ends where it does, as GitHub would read it as one anyway', () => {
    expect(escapeText('see https://example.com.', true, 'flow')).toBe('see <https://example.com>.');
    expect(escapeText('at www.example.com*', true, 'flow')).toBe('at [www.example.com](http://www.example.com)\\*');
    expect(escapeText('(https://example.com/a_(b))', true, 'flow')).toBe('(<https://example.com/a_(b)>)');
    // Inside a link it's text.
    expect(escapeText('https://example.com', true, 'flow', false)).toBe('https://example.com');
  });

  it('leaves a www or scheme with nothing after it as text, never an address of nothing', () => {
    for (const text of [
      ' www.',
      'www.\nx',
      'see https://.',
      'a www.. b',
      'www.~',
      'see www.* x',
      'www._',
      'www.~~a~~',
    ]) {
      const out = escapeText(text, true, 'flow');
      expect(out).not.toMatch(/<www>|<https?:\/\/>/);
      expect(readsAs(out)).toBe(text.replace(/^ /, ''));
    }
  });

  // Every CommonMark and GFM block start, on a line of its own and on the line after another: none of them may turn
  // the paragraph into anything else (a table, a setext heading, a list, code, HTML…).
  const blockStarts = [
    '|---|',
    '|-',
    ':-',
    '| - |',
    '|:-|-:',
    '-|-',
    ':-:|',
    ' | a |',
    '=',
    '==',
    '-',
    '---',
    '***',
    '___',
    '* * *',
    '# h',
    '###### h',
    '> q',
    '- l',
    '+ l',
    '* l',
    '- [ ] t',
    '1. l',
    '1) l',
    '7. l',
    '```',
    '~~~',
    '``` js',
    '<div>',
    '<!-- c',
    '<pre>',
    '<?x',
    '<!X',
    '<![CDATA[',
    '<a href="x">',
    '</a>',
    '[a]: /x',
    '[^n]: note',
    '    code',
    '\tcode',
    '\t- l',
    '  > q',
  ];
  it.each(blockStarts)('keeps %j as text, first or after another line', (start) => {
    const text = start.replace(/^[ \t]+/, '');
    expect(readsAs(escapeText(start, true, 'flow'))).toBe(text);
    expect(readsAs(escapeText(`Name\n${start}`, true, 'flow'))).toBe(`Name\n${text}`);
    expect(readsAs(escapeText(`a | b\n${start}`, true, 'flow'))).toBe(`a | b\n${text}`);
  });

  it('writes a form feed or a vertical tab as a space, and no other control character', () => {
    expect(escapeText('ff\fpage v\u000btab', true, 'flow')).toBe('ff page v tab');
    expect(escapeText('a\u0000b\u001bc\u007fd', true, 'flow')).toBe('abcd');
  });

  it('leaves an underscore inside a word alone', () => {
    expect(escapeText('snake_case', true, 'flow')).toBe('snake_case');
    expect(escapeText('_x', true, 'flow')).toBe('\\_x');
  });

  it('only escapes a line start where one is', () => {
    expect(escapeText('# x', false, 'flow')).toBe('# x');
    expect(escapeLineStart('    indented')).toBe('indented');
    expect(escapeLineStart('12. twelve')).toBe('12\\. twelve');
  });

  it('puts a heading or a cell on one line, and escapes a pipe in a cell', () => {
    expect(escapeText('a\nb', true, 'heading')).toBe('a b');
    expect(escapeText('a | b', false, 'cell')).toBe('a \\| b');
  });
});

describe('inline code', () => {
  const codes = ['x', 'a `tick`', '`starts', 'ends`', ' padded ', '``double``', '   '];
  for (const code of codes) {
    it(`keeps ${JSON.stringify(code)}`, () => {
      const [block] = parseMarkdown(codeSpan(code, 'flow'));
      expect(block).toEqual({ t: 'paragraph', children: [{ t: 'code', text: code }] });
    });
  }

  it('escapes a pipe in a table cell', () => {
    expect(codeSpan('a|b', 'cell')).toBe('`a\\|b`');
  });
});

describe('addresses', () => {
  it('are bracketed when a parenthesis would end them', () => {
    expect(destination('https://example.com/a_(b)')).toBe('<https://example.com/a_(b)>');
    expect(destination('https://example.com/')).toBe('https://example.com/');
  });
});
