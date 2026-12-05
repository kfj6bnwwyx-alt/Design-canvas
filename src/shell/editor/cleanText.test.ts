import { describe, expect, it } from 'vitest';
import { cleanText, hasStray } from './cleanText.ts';

describe('text coming into the editor', () => {
  it.each([
    ['﻿Notes from the file', 'Notes from the file'],
    ['a﻿b', 'ab'],
    ['see https://example.com\u001b[0m done', 'see https://example.com[0m done'],
    ['www.b\u0001', 'www.b'],
    ['http://\u0001', 'http://'],
    ['a\u0000b', 'ab'],
    ['a\u007fb\u0085c\u009fd\u0080e', 'abcde'],
    ['a bell\u0007 rung', 'a bell rung'],
    ['carriage\rreturn', 'carriagereturn'],
  ])('loses what Markdown can’t keep or show: %j', (text, clean) => {
    expect(hasStray(text)).toBe(true);
    expect(cleanText(text)).toBe(clean);
    expect(hasStray(clean)).toBe(false);
  });

  it('makes a form feed or a vertical tab a space, so the words either side stay apart', () => {
    expect(cleanText('ff\fpage and v\u000btab')).toBe('ff page and v tab');
  });

  it('makes a line or paragraph separator a space, as a text block is one run of text', () => {
    expect(cleanText('one two three')).toBe('one two three');
  });

  it.each([
    ['tabs and line ends', 'a\tb\nc'],
    ['other scripts and emoji', '中文「引用」😀 👨‍👩‍👧'],
    ['combining marks and invisible spaces', 'é a​b c　d‍e'],
    ['punctuation', '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~'],
  ])('keeps %s as they are', (_, text) => {
    expect(hasStray(text)).toBe(false);
    expect(cleanText(text)).toBe(text);
  });
});
