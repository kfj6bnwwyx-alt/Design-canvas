import { parse } from 'parse5';
import { describe, expect, it } from 'vitest';
import { selectedIn, unfollowedSelector } from './privateSelect.ts';

const ids = (html: string, ...selectors: string[]) =>
  [...selectedIn(parse(html), selectors)].map((el) => el.attrs.find((a) => a.name === 'id')?.value);

const PAGE = `<!doctype html><body><section id="s"><p id="a" class="acct">1</p><p id="b" class="acct open">2</p>
  <div id="c" data-pii="x">3</div><div id="d"><i id="e" data-Kind="Bank-1">4</i></div></section>
  <x-a id="h"><template shadowrootmode="open"><section id="r"><b id="f" class="acct" data-pii>5</b></section></template></x-a>
  <svg id="g"><linearGradient id="k" viewBox="0"/></svg></body>`;

describe('what a private selector names in a page read on the server', () => {
  it.each([
    [['[data-pii]'], ['c', 'f']],
    [['section > .acct:not(.open)'], ['a', 'f']],
    [
      ['.is-secret', '#d > i, #a'],
      ['a', 'e'],
    ],
    [['[data-kind^="bank" i]'], ['e']],
    [
      ['p + p', '.acct ~ [data-pii]:not(b)'],
      ['b', 'c'],
    ],
    [['section:has([data-kind])'], ['s']],
    [['section :is(i, b)'], ['e', 'f']],
    [['body section > :nth-child(2)'], ['b']],
    [['section > p:first-of-type'], ['a']],
    [['linearGradient[viewBox]'], ['k']],
    [['.ACCT'], []],
  ])('%j', (selectors, found) => {
    expect(ids(PAGE, ...selectors).sort()).toEqual([...found].sort());
  });

  it('goes by letters of either case for a class in a page with no doctype, as a browser does', () => {
    expect(ids('<p id="a" class="who">x</p>', '.WHO')).toEqual(['a']);
  });

  it.each([
    '.a:hover',
    'input:checked',
    '.a::before',
    '.x:contains("a")',
    '[a!="b"]',
    '> .a',
    '.a >',
    ':host .a',
    '.a:nth-child(2 of .b)',
    '.a || .b',
    'svg|a',
    '..a',
    '.a!b',
    '.1a',
    '$x',
    '.a:not(.b:focus)',
    ':is()',
  ])('says it can’t follow %s, and never passes over it', (selector) => {
    expect(unfollowedSelector(['.ok', selector])).toBe(selector);
    expect(() => selectedIn(parse(PAGE), ['.ok', selector])).toThrow(selector);
  });

  it('follows ordinary ones', () => {
    expect(
      unfollowedSelector([
        '.a',
        '#b [x="1"]',
        'a:not(.b, .c):last-child',
        '.md\\:p-2',
        '[a="..!"]',
        'li:nth-child(2n + 1)',
        '.é',
      ]),
    ).toBeUndefined();
  });
});
