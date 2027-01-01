import { parse } from 'parse5';
import { describe, expect, it } from 'vitest';
import { selectedIn, slowSelector, unfollowedSelector } from './privateSelect.ts';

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

/** Told by walking the tree by hand, with none of the engine: what each part of a selector asks of an element. */
describe('every shape of selector, with a tag name in its last part and without', () => {
  const MARKUP = `<!doctype html><body><main id="m" class="acct"><div id="d1" class="x"><p id="p1" class="acct">a</p>
    <p id="p2">b<i id="i1" class="x"></i></p><p id="p3" class="acct open" data-pii="a b"><b id="b1" class="x">c</b></p></div>
    <div id="d2"><span id="s1" class="avatar"></span><p id="p4" class="acct" data-pii>d</p></div></main></body>`;
  type El = ReturnType<typeof all>[number];
  const all = (html: string) => [...selectedIn(parse(html), ['*'])];
  const of = (el: El, name: string) => el.attrs.find((a) => a.name === name)?.value;
  const hasClass = (name: string) => (el: El) => (of(el, 'class') ?? '').split(' ').includes(name);
  const up = (el: El): El[] => {
    const parent = el.parentNode as El | null;
    return parent && 'attrs' in parent ? [parent, ...up(parent)] : [];
  };
  const kids = (el: El) => (el.childNodes as El[]).filter((c) => 'attrs' in c);
  const under = (el: El): El[] => kids(el).flatMap((c) => [c, ...under(c)]);
  const earlier = (el: El) => {
    const row = up(el)[0] ? kids(up(el)[0]) : [];
    return row.slice(0, row.indexOf(el));
  };
  type Test = (el: El) => boolean;
  const LAST: [string, Test][] = [
    ['.acct', hasClass('acct')],
    ['#p1', (el) => of(el, 'id') === 'p1'],
    ['[data-pii]', (el) => of(el, 'data-pii') !== undefined],
    ['[data-pii~="b"]', (el) => (of(el, 'data-pii') ?? '').split(' ').includes('b')],
    [':not(.open)', (el) => !hasClass('open')(el)],
    [':not([data-pii], .x)', (el) => of(el, 'data-pii') === undefined && !hasClass('x')(el)],
    [':is(.open, .x)', (el) => hasClass('open')(el) || hasClass('x')(el)],
    [':where(.acct:not(.open))', (el) => hasClass('acct')(el) && !hasClass('open')(el)],
    [':has(.x)', (el) => under(el).some(hasClass('x'))],
    [':has(> .avatar)', (el) => kids(el).some(hasClass('avatar'))],
    [':has(+ p)', (el) => kids(up(el)[0] ?? el)[earlier(el).length + 1]?.tagName === 'p' && up(el).length > 0],
    [':first-child', (el) => earlier(el).length === 0],
    [':nth-child(2)', (el) => earlier(el).length === 1],
    [
      '.acct:not(.open):nth-of-type(1)',
      (el) => hasClass('acct')(el) && !hasClass('open')(el) && !earlier(el).some((b) => b.tagName === el.tagName),
    ],
  ];
  const TAGS: [string, Test][] = [
    ['', () => true],
    ...['p', 'div', 'P'].map((t): [string, Test] => [t, (el) => el.tagName === t.toLowerCase()]),
    ['*', () => true],
  ];
  const BEFORE: [string, (el: El) => El[] | null][] = [
    ['', () => null],
    ['div ', (el) => up(el).filter((a) => a.tagName === 'div')],
    [
      'div.x > ',
      (el) =>
        up(el)
          .slice(0, 1)
          .filter((a) => a.tagName === 'div' && hasClass('x')(a)),
    ],
    [
      'p + ',
      (el) =>
        earlier(el)
          .slice(-1)
          .filter((a) => a.tagName === 'p'),
    ],
    ['p.acct ~ ', (el) => earlier(el).filter((a) => a.tagName === 'p' && hasClass('acct')(a))],
  ];
  const shapes = BEFORE.flatMap(([lead, around]) =>
    TAGS.flatMap(([tag, isTag]) =>
      LAST.map(([rest, holds]) => ({
        selector: `${lead}${tag}${rest}`,
        test: (el: El) => isTag(el) && holds(el) && (around(el)?.length ?? 1) > 0,
      })),
    ),
  );

  it('names what a walk by hand does', () => {
    expect(shapes.length).toBeGreaterThan(300);
    const doc = parse(MARKUP);
    const every = [...selectedIn(doc, ['*'])];
    for (const { selector, test } of shapes) {
      const found = [...selectedIn(doc, [selector])].map((el) => el.attrs[0]?.value ?? el.tagName);
      expect({ selector, found }).toEqual({
        selector,
        found: every.filter(test).map((el) => el.attrs[0]?.value ?? el.tagName),
      });
    }
  });

  it('names the same when it is asked again, one after another or together', () => {
    const doc = parse(MARKUP);
    const some = shapes.filter((_, i) => i % 7 === 0);
    const one = new Set(some.flatMap(({ selector }) => [...selectedIn(doc, [selector])]));
    expect(
      selectedIn(
        doc,
        some.map((s) => s.selector),
      ),
    ).toEqual(one);
  });
});

describe('a component’s own children', () => {
  it('don’t count the template its open root is written as, which a browser takes away', () => {
    const html = `<!doctype html><x-card><template shadowrootmode="open"><b id="in"></b></template><p id="one"></p><p id="two"></p></x-card>`;
    expect(ids(html, 'x-card > :first-child')).toEqual(['one']);
    expect(ids(html, 'x-card > :nth-child(2)')).toEqual(['two']);
  });
});

describe('a selector that would hold the canvas up', () => {
  it.each([
    ['nested :has()', `${':has('.repeat(30)}.a${')'.repeat(30)}`],
    ['one :has() in another', 'div:has(p:has(.a))'],
    ['too deep a nest', ':not(:is(:not(:is(:not(.a)))))'],
    ['too many steps', `.q ${'* '.repeat(12)}.a`],
  ])('is refused as it is read: %s', (_, selector) => {
    expect(unfollowedSelector([selector])).toBe(selector);
  });

  it('stops with its name once it has taken its share, and takes nothing for left out', () => {
    const many = `<!doctype html><i class="q"></i>${'<div></div>'.repeat(6000)}`;
    const slow = '.q ~ * ~ * ~ div';
    expect(unfollowedSelector([slow])).toBeUndefined();
    expect(slowSelector([slow])).toBeUndefined();
    expect(() => selectedIn(parse(many), ['.a', slow])).toThrow(`“${slow}”`);
    expect(slowSelector(['.a', slow])).toBe(slow);
    // It can be followed: what is wrong with it is told apart.
    expect(unfollowedSelector([slow])).toBeUndefined();
    // It is stopped by steps, never by time, but has to take them all first (`MAX_STEPS`), a second or so of a processor
    // that a busy machine gives in many more. The count is kept in there, so nothing out here could be asserted for it.
  }, 60_000);

  it.each([
    ['li:nth-child(3)', 1],
    ['li:nth-last-child(3)', 1],
    ['li:nth-of-type(2n)', 15_000],
    ['li:first-child', 1],
    ['li:last-child', 1],
    ['li:last-of-type', 1],
    ['li:not(:first-child)', 29_999],
  ])('is not a place in a long flat list: %s', (selector, size) => {
    const items = '<li>a</li>'.repeat(30_000);
    expect(selectedIn(parse(`<!doctype html><ul>${items}</ul>`), [selector]).size).toBe(size);
    expect(slowSelector([selector])).toBeUndefined();
  });

  it('is not what an ordinary list is, on a large page', () => {
    const rows = '<tr><td class="who">a</td><td>b</td><td>c</td></tr>'.repeat(5000);
    const list = [
      'td.who',
      'tr:has(> .open)',
      'table td:not(.open):nth-child(2)',
      '[data-pii] *',
      'main section > .acct',
    ];
    expect(selectedIn(parse(`<!doctype html><main><table>${rows}</table></main>`), list).size).toBe(10_000);
  });
});
