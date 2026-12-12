// The floor everything else stands on: any text, written as a plain paragraph (the last resort, `flattened`), reads
// back as that text. Random texts over every ASCII punctuation mark and the characters that start addresses, blocks
// and entities; `npm run test:plain` runs 200,000 of them, the suite a smaller number.

import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { flattened } from './fresh.ts';
import { editorSchema } from './schema.ts';
import { meaning, readDoc } from './sourceDoc.ts';

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const schema = editorSchema();
const NONE = { before: null, after: null };
const CASES = Number(process.env.PLAIN_TEXT_CASES) || 6000;

const PUNCTUATION = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).filter(
  (c) => !/[A-Za-z0-9]/.test(c),
);
/** Written as code points, so no formatter makes them invisible in the source. */
const STRAY = [0x0, 0x1, 0x1b, 0x7f, 0x85, 0x9f, 0xfeff, 0x2028, 0x2029, 0xd, 0xc, 0xb].map((c) =>
  String.fromCharCode(c),
);
const ALPHABET = [
  ...PUNCTUATION,
  'a',
  'Z',
  '1',
  '1.',
  '2)',
  'www.',
  'WWW.',
  'http://',
  'https://',
  'mailto:',
  'x.co',
  'a@b',
  '@',
  '&amp;',
  '&#32;',
  '\\',
  '\n',
  '\n',
  '\t',
  '    ',
  '---',
  '|-',
  ':-',
  '```',
  '<div>',
  '[^1]',
  '中',
  '「',
  '」',
  'を',
  '😀',
  'é',
  '​',
  ' ',
  '　',
  // What Markdown can't keep or show: the editor takes these out as they come in, and the writer copes if one is there.
  ...STRAY,
];

/** A text as JSON with every character past ASCII as its code, so an invisible one shows in a failure. */
const shown = (text: string) =>
  JSON.stringify(text).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

/** Why this text, made a plain paragraph, doesn't read back as itself, or null. */
function plainFault(text: string): string | null {
  // A code block's lines become a paragraph's lines, a line break between each.
  const fresh = flattened(schema.node('codeBlock', null, text ? [schema.text(text)] : []), NONE);
  if (!fresh) return 'not written';
  const back = readDoc(`${fresh.md}\n`, schema);
  if (!back) return `not read: ${shown(fresh.md)}`;
  const blocks = back.doc.content.content.filter((b) => meaning(b) !== meaning(schema.node('paragraph')));
  if (blocks.length > 1) return `${blocks.length} blocks: ${shown(fresh.md)}`;
  const got = blocks[0] ?? schema.node('paragraph');
  return meaning(got) === meaning(fresh.node) ? null : `reads as ${got.toString()}: ${shown(fresh.md)}`;
}

describe('plain text', () => {
  it.each([
    ['Name\n|---|'],
    ['Name\n|-'],
    ['Name\n:-'],
    ['Name\n| - |'],
    ['Name\n|:-|-:'],
    ['see www.(www.~'],
    ['www._www.\\'],
    ['at www.&http://s\\'],
    ['www.www.x'],
    ['www.\nwww.~'],
    ['\ufeffNotes from the file'],
    ['a\n\ufeffb'],
    ['see https://example.com\u001b[0m done'],
    ['www.b\u0001'],
    ['http://\u0001'],
    ['go www.x.com\u007f'],
    ['go www.x.com\u0085'],
    ['a\u0000b'],
    ['a\rb'],
    ['http://www.'],
    ['ff\fpage'],
    ['v\u000btab'],
    // An email whose name starts `www.`: GFM makes a mail link of it, which is shown as its text.
    ['WWW.@x.co'],
    ['www.-@e.f'],
    ['www._a@b.co'],
    ['aa:www.-a.b-c+d@e.f'],
    ['#www.]http://{+&#32;\r'],
  ])('reads back as itself: %j', (text) => {
    expect(plainFault(text)).toBeNull();
  });

  it(`always reads back as itself, whatever the text (${CASES} random texts)`, () => {
    const bad: string[] = [];
    for (const seed of [7, 8, 9, 10]) {
      const r = seeded(seed);
      for (let k = 0; k < CASES / 4; k++) {
        const length = 1 + Math.floor(r() * 16);
        const text = Array.from({ length }, () => ALPHABET[Math.floor(r() * ALPHABET.length)]).join('');
        const why = plainFault(text);
        if (why) bad.push(`${shown(text)} ${why}`);
      }
    }
    expect(bad.slice(0, 8)).toEqual([]);
    expect(bad.length).toBe(0);
  });
});

// The reviewer's structured generator: lines that start like a block (a setext underline, a table's delimiter row, a
// fence, HTML, a definition, a list marker…), then text that looks like an address, an entity, an escape or emphasis,
// joined by line ends and blank lines.
const STARTS: ((r: () => number) => string)[] = [
  (r) => '='.repeat(1 + Math.floor(r() * 5)),
  (r) => '-'.repeat(1 + Math.floor(r() * 5)),
  () => ' ===  ',
  ...['- - -', '* * *', '_ _ _', '***', '___', '|---|', '| --- | :-: |', '--- | ---', ':--|--:', ' :-: ', '-|-']
    .concat(['|:', '-:', '--:|', '#\tx', '#', '###### h', '####### h', '# #', '\t# x', '1) x', '0. x', '1234567890. x'])
    .concat([
      '01. x',
      '2.x',
      '```js x',
      '~~~',
      '~~~ ~',
      '``` `',
      '````',
      '<script>',
      '<pre',
      '<style>x',
      '<!-- c',
      '-->',
    ])
    .concat(['<?php', '<!DOCTYPE', '<![CDATA[', '<div', '</table>', '<custom-el a="b">', '<a href="x">', '</x>'])
    .concat([
      '[a]: /u',
      '[a]: <x> "t"',
      '[^x]: note',
      '[^x]:',
      '[ ]',
      '[x] y',
      '    code',
      '\tcode',
      '  > q',
      '>',
      '>>',
    ])
    .concat(['+ x', '+', '-\tx', '* x', '- [ ] t', '- [x]', '\\', '\\\\', ':-)', '| pipe', '|', '||', '::: note', '$$'])
    .concat(['%%', '=)', '+1'])
    .map((s) => () => s),
  (r) => `${Math.floor(r() * 2e9)})`,
];
const INLINE = [
  ...['www.', 'www.www.', 'www.a', 'www.a.b', 'WwW.x.y/', 'www.-', 'www.x_y.z', 'http://', 'https://x', 'xhttp://y.z'],
  ...[
    'ahttps://b.c/d(e)',
    'http://a.b/c?d=e&f;',
    'http://a.b.',
    'a@b',
    'a.b-c+d@e.f',
    'a@b.c.',
    'a@b_c.d',
    'mailto:a@b.c',
  ],
  ...['xmpp:a@b.c', '<a@b.c>', '<http://x>', '<foo:bar>', '&amp;', '&#35;', '&#x23;', '&copy;', '&nosuch;', '&', '&#;'],
  '&#99999999;',
  ...'!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'.split('').map((c) => `\\${c}`),
  ...[
    '`',
    '``',
    '```',
    '~',
    '~~',
    '~~~',
    '*',
    '**',
    '***',
    '_',
    '__',
    '_a_',
    '*a*',
    '“*',
    '*”',
    '（*',
    '*）',
    '中*',
    '*文',
  ],
  ...['中_文', '¡_', '_¿', '<', '>', '<>', '<a>', '</a>', '<!---->', '![', '](', '![a](b)', '[a](b)', '[a]', '[a][b]'],
  ...['[^', '[^1]', '^]', 'é', '😀', 'a', 'Z', '9', '中', '|', ':', '-', '=', '#', '.', ')', '!', '"', "'", '$', '%'],
  ...['^', '{', '}', '+', '\t', '  ', ' ', '\r\n'],
  ...[0xa0, 0x200b, 0x200d, 0x301, 0xd800, 0xdc00, 0x2003, 0x3000].map((c) => String.fromCharCode(c)),
  ...STRAY,
];

function structured(r: () => number): string {
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)] as T;
  const line = () => {
    let s = r() < 0.55 ? pick(STARTS)(r) : '';
    const n = Math.floor(r() * 6);
    for (let i = 0; i < n; i++) s += pick(INLINE);
    if (r() < 0.15) s += '\\';
    if (r() < 0.1) s += '  ';
    return s;
  };
  const k = 1 + Math.floor(r() * 4);
  return Array.from({ length: k }, line).join(pick(['\n', '\n', '\n', '\n\n', '\n \n']));
}

describe('plain text built to look like Markdown', () => {
  it(`always reads back as itself (${CASES / 2} texts)`, () => {
    const bad: string[] = [];
    for (const seed of [1, 2]) {
      const r = seeded(seed);
      for (let k = 0; k < CASES / 4; k++) {
        const text = structured(r);
        const why = plainFault(text);
        if (why) bad.push(`${shown(text)} ${why}`);
      }
    }
    expect(bad.slice(0, 8)).toEqual([]);
    expect(bad.length).toBe(0);
  });
});
