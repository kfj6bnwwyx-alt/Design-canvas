import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx } from '../model/editFixtures.ts';
import { recordToken } from '../model/tokenEdits.ts';
import {
  choicesOf,
  followed,
  followsNote,
  groupOf,
  groupRows,
  isSize,
  mergeLive,
  omittedNotice,
  screensToRead,
  searchRows,
  tokenRows,
  unreadableNotice,
} from './tokenRows.ts';

describe('groupOf', () => {
  it('puts what a colour well can show among the colours, in any notation it reads', () => {
    for (const v of ['#0a66c2', '#fff', 'rgb(1, 2, 3)', 'rgba(0,0,0,.5)', 'oklch(0.6 0.15 250)', 'transparent'])
      expect(groupOf(v), v).toBe('colors');
  });

  it('puts lengths and numbers among the sizes', () => {
    for (const v of ['16px', '1.5rem', '50%', '0', '700', '-2px', '4px 8px', '.5em', '200ms'])
      expect(groupOf(v), v).toBe('sizes');
  });

  it('puts the rest among the others: stacks, shadows, keywords, calculations', () => {
    for (const v of ['"Inter", sans-serif', '0 1px 2px rgba(0,0,0,.2)', 'none', 'calc(1rem + 2px)', 'ease-in', 'red'])
      expect(groupOf(v), v).toBe('other');
  });
});

describe('tokenRows with a declaration the page could read', () => {
  it('shows the computed value, as the page has it, and keeps it as the original of an edited token', () => {
    const edits = recordToken(
      [],
      { name: '--brand', from: 'var(--blue-500)', computed: '#3b82f6', to: '#ff0000' },
      ctx(),
    );
    const [row] = tokenRows([{ name: '--brand', value: '#3b82f6', declared: 'var(--blue-500)' }], edits);
    expect(row).toMatchObject({ value: '#ff0000', original: '#3b82f6', edited: true });
  });
});

describe('a token that follows another', () => {
  it('says what it follows, and only for a declaration that refers to another property', () => {
    expect(followed('var(--brand)')).toBe('var(--brand)');
    expect(followed('calc(var(--gap) * 2)')).toBe('calc(var(--gap) * 2)');
    expect(followed('#ff0000')).toBeUndefined();
    expect(followed(undefined)).toBeUndefined();
  });

  it('carries it on the row, and says typing writes a literal', () => {
    const [row] = tokenRows([{ name: '--link', value: '#ff0000', declared: 'var(--brand)' }], []);
    expect(row?.follows).toBe('var(--brand)');
    expect(followsNote('var(--brand)')).toContain('literal');
    const [plain] = tokenRows([{ name: '--x', value: '#fff', declared: '#fff' }], []);
    expect(plain && 'follows' in plain).toBe(false);
  });
});

describe('a token that points at another', () => {
  const live = [
    { name: '--a', value: '#ff8800' },
    { name: '--b', value: '#ff8800', declared: 'var(--a)' },
    { name: '--c', value: '8px', declared: 'calc(var(--x) * 2)' },
    { name: '--d', value: '#123456' },
  ];
  const find = (rows: ReturnType<typeof tokenRows>, name: string) => rows.find((r) => r.name === name);

  it('names the one it points at when its declaration is exactly that reference, and not for a calculation', () => {
    const rows = tokenRows(live, []);
    expect(find(rows, '--b')).toMatchObject({ pointsAt: '--a', follows: 'var(--a)' });
    expect(find(rows, '--c')?.follows).toBe('calc(var(--x) * 2)');
    expect(find(rows, '--c') && 'pointsAt' in (find(rows, '--c') ?? {})).toBe(false);
  });

  it('shows a reference typed over a literal as pointing there, with the value it brings and the page’s as the original', () => {
    const edits = recordToken([], { name: '--a', from: '#ff8800', to: 'var(--d)' }, ctx());
    const row = find(tokenRows(live, edits), '--a');
    expect(row).toMatchObject({
      pointsAt: '--d',
      follows: 'var(--d)',
      value: '#123456',
      original: '#ff8800',
      edited: true,
    });
    expect(row?.group).toBe('colors');
  });

  it('shows the value a token it follows is edited to, so a follower never shows the old one', () => {
    const edits = recordToken([], { name: '--a', from: '#ff8800', to: '#00ff00' }, ctx());
    const rows = tokenRows(live, edits);
    expect(find(rows, '--b')).toMatchObject({ value: '#00ff00', edited: false, pointsAt: '--a' });
  });

  it('keeps the declaration as the original when a reference is typed over a reference', () => {
    const edits = recordToken([], { name: '--b', from: 'var(--a)', computed: '#ff8800', to: 'var(--d)' }, ctx());
    expect(find(tokenRows(live, edits), '--b')).toMatchObject({
      pointsAt: '--d',
      value: '#123456',
      original: '#ff8800',
    });
  });

  it('shows no reference for a literal typed over one', () => {
    const edits = recordToken([], { name: '--b', from: 'var(--a)', computed: '#ff8800', to: '#00ff00' }, ctx());
    const row = find(tokenRows(live, edits), '--b');
    expect(row?.value).toBe('#00ff00');
    expect(row && 'pointsAt' in row).toBe(false);
  });
});

describe('isSize', () => {
  it('takes up to four lengths in a row and no more', () => {
    expect(isSize('1px 2px 3px 4px')).toBe(true);
    expect(isSize('1px 2px 3px 4px 5px')).toBe(false);
    expect(isSize('1px solid')).toBe(false);
  });
});

describe('tokenRows', () => {
  const live = [
    { name: '--brand', value: '#111111' },
    { name: '--gap', value: '4px' },
  ];
  const edits = recordToken([], { name: '--brand', from: '#111111', to: '#ff0000' }, ctx());

  it('lists the page’s tokens in its order, with an edited one showing the edit’s value and what the page has', () => {
    expect(tokenRows(live, edits)).toEqual([
      { name: '--brand', value: '#ff0000', original: '#111111', group: 'colors', edited: true },
      { name: '--gap', value: '4px', original: '4px', group: 'sizes', edited: false },
    ]);
  });

  it('still lists an edited token the page no longer reports, so it can be reset', () => {
    const rows = tokenRows([{ name: '--gap', value: '4px' }], edits);
    expect(rows.map((r) => r.name)).toEqual(['--gap', '--brand']);
    expect(rows[1].edited).toBe(true);
  });

  it('is empty for a page with none', () => {
    expect(tokenRows([], [])).toEqual([]);
  });
});

describe('searchRows', () => {
  const rows = tokenRows(
    [
      { name: '--color-brand', value: '#0a66c2' },
      { name: '--radius-lg', value: '12px' },
      { name: '--font-body', value: '"Inter", sans-serif' },
    ],
    [],
  );

  it('keeps the rows with every word in the name or the value, whatever the case or the leading dashes', () => {
    expect(searchRows(rows, 'BRAND').map((r) => r.name)).toEqual(['--color-brand']);
    expect(searchRows(rows, '--radius').map((r) => r.name)).toEqual(['--radius-lg']);
    expect(searchRows(rows, 'inter sans').map((r) => r.name)).toEqual(['--font-body']);
    expect(searchRows(rows, '12px').map((r) => r.name)).toEqual(['--radius-lg']);
  });

  it('is all of them for no words, and none for words that are nowhere', () => {
    expect(searchRows(rows, '  ')).toHaveLength(3);
    expect(searchRows(rows, 'nothing')).toEqual([]);
  });
});

describe('groupRows', () => {
  it('gives the groups that have rows, in the panel’s order', () => {
    const rows = tokenRows(
      [
        { name: '--a', value: 'none' },
        { name: '--b', value: '#fff' },
      ],
      [],
    );
    expect(groupRows(rows).map((g) => [g.label, g.rows.length])).toEqual([
      ['Colours', 1],
      ['Other', 1],
    ]);
  });
});

describe('groupRows with layers', () => {
  const rows = tokenRows(
    [
      { name: '--action', value: '#cd6f49', declared: 'var(--clay)' },
      { name: '--clay', value: '#cd6f49', declared: '#cd6f49' },
      { name: '--size', value: '4px', declared: '4px' },
      { name: '--pad', value: '4px', declared: 'var(--size)' },
      { name: '--font', value: 'serif', declared: 'serif' },
      { name: '--body', value: 'serif', declared: 'var(--font)' },
    ],
    [],
  );
  const shape = (groups: ReturnType<typeof groupRows>) =>
    groups.map((g) => [g.label, g.rows.map((r) => r.name), g.raw.map((r) => r.name)]);

  it('takes the raw values of colours and sizes apart, and none of the rest', () => {
    expect(shape(groupRows(rows))).toEqual([
      ['Colours', ['--action'], ['--clay']],
      ['Sizes', ['--pad'], ['--size']],
      ['Other', ['--font', '--body'], []],
    ]);
  });

  it('still knows a raw value when a search has left only it', () => {
    expect(shape(groupRows(searchRows(rows, 'clay')))).toEqual([['Colours', [], ['--clay']]]);
  });
});

describe('mergeLive', () => {
  it('is the union of what screens report, the first screen’s value standing for a token they share', () => {
    expect(
      mergeLive([
        [{ name: '--a', value: '1px' }],
        [
          { name: '--a', value: '2px' },
          { name: '--b', value: '3px' },
        ],
      ]),
    ).toEqual([
      { name: '--a', value: '1px' },
      { name: '--b', value: '3px' },
    ]);
  });
});

describe('screensToRead', () => {
  const frame = (id: string, path: string, variantOf?: string): FrameModel =>
    ({
      id,
      path,
      device: 'Laptop',
      x: 0,
      y: 0,
      ...(variantOf && { variant: { name: 'V', of: variantOf } }),
    }) as FrameModel;

  it('asks one connected screen for each page, the ordinary ones before variants, and no screen that is not connected', () => {
    const frames = [frame('v', '/', 'a'), frame('a', '/'), frame('b', '/'), frame('c', '/x'), frame('d', '/y')];
    expect(screensToRead(frames, { v: true, a: true, b: true, c: true })).toEqual(['a', 'c']);
  });

  it('asks nobody when no screen is connected', () => {
    expect(screensToRead([frame('a', '/')], {})).toEqual([]);
  });
});

describe('choicesOf', () => {
  const rows = tokenRows(
    [
      { name: '--surface', value: '#feffee' },
      { name: '--card-pad', value: '16px' },
      { name: '--pad-pair', value: '4px 8px' },
      { name: '--leading', value: '1.5' },
      { name: '--font', value: '"Inter", sans-serif' },
      { name: '--ink', value: 'rgb(0, 0, 0)' },
    ],
    [],
  );

  it('offers an opacity field the tokens that are 0 to 1 or a percentage, as percents', () => {
    const r = tokenRows(
      [
        { name: '--fade', value: '0.5' },
        { name: '--dim', value: '30%' },
        { name: '--leading', value: '1.5' },
        { name: '--card-pad', value: '16px' },
        { name: '--none', value: '0' },
      ],
      [],
    );
    expect(choicesOf(r).opacities).toEqual([
      { name: '--fade', value: '50%' },
      { name: '--dim', value: '30%' },
      { name: '--none', value: '0%' },
    ]);
  });

  it('offers the colours to a colour field, with what each comes to', () => {
    expect(choicesOf(rows).colors).toEqual([
      { name: '--surface', value: '#feffee' },
      { name: '--ink', value: 'rgb(0, 0, 0)' },
    ]);
  });

  it('offers a number field the sizes that are one length or number, not a pair or anything else', () => {
    expect(choicesOf(rows).sizes).toEqual([
      { name: '--card-pad', value: '16px' },
      { name: '--leading', value: '1.5' },
    ]);
  });

  it('offers the tokens of the part of the page the element is in first, each saying which part', () => {
    const parts = [
      { selector: '.card', name: '--tight', declared: 'var(--card-pad)', value: '8px' },
      { selector: '.card', name: '--tint', declared: 'rebeccapurple', value: 'rebeccapurple', color: 'rgb(1, 2, 3)' },
      { selector: '#app', name: '--dim', declared: '40%', value: '40%' },
      { selector: '#app', name: '--stack', declared: 'serif', value: 'serif' },
    ];
    const { colors, sizes, opacities } = choicesOf(rows, parts);
    expect(sizes.map((c) => [c.name, c.value, c.part])).toEqual([
      ['--tight', '8px', '.card'],
      ['--dim', '40%', '#app'],
      ['--card-pad', '16px', undefined],
      ['--leading', '1.5', undefined],
    ]);
    expect(colors[0]).toEqual({ name: '--tint', value: 'rgb(1, 2, 3)', part: '.card' });
    expect(opacities).toEqual([{ name: '--dim', value: '40%', part: '#app' }]);
  });

  it('offers a part’s token in place of the page’s own of that name, which the element does not have', () => {
    const { sizes } = choicesOf(rows, [{ selector: '.card', name: '--card-pad', declared: '2px', value: '2px' }]);
    expect(sizes.filter((c) => c.name === '--card-pad')).toEqual([{ name: '--card-pad', value: '2px', part: '.card' }]);
  });

  it('puts the tokens the element’s page doesn’t declare after those it does, marked', () => {
    const { colors, sizes } = choicesOf(rows, [], (name) => name === '--ink' || name === '--leading');
    expect(colors).toEqual([
      { name: '--ink', value: 'rgb(0, 0, 0)' },
      { name: '--surface', value: '#feffee', elsewhere: true },
    ]);
    expect(sizes.map((c) => [c.name, c.elsewhere])).toEqual([
      ['--leading', undefined],
      ['--card-pad', true],
    ]);
  });

  it('marks none of the canvas’s own new tokens, which every screen is shown', () => {
    const own = rows.map((r) => ({ ...r, previewed: true as const }));
    expect(choicesOf(own, [], () => false).colors.some((c) => c.elsewhere)).toBe(false);
  });

  it('offers none when the page has none', () => {
    expect(choicesOf([])).toEqual({ colors: [], sizes: [], opacities: [] });
  });
});

describe('omittedNotice', () => {
  it('says nothing when none were left out', () => {
    expect(omittedNotice(0)).toBe('');
  });

  it('says how many, and that they can not be changed here', () => {
    expect(omittedNotice(1)).toContain('At least 1 more token is left out');
    expect(omittedNotice(40)).toContain('At least 40 more tokens are left out');
    expect(omittedNotice(40)).toContain('first 500');
  });
});

describe('tokenRows with colours the value does not show', () => {
  it('paints a value the canvas reads by itself, whatever the browser computes it as', () => {
    // A computed colour comes back as `oklab()`, which alpha beside the well would then be written from.
    const live = [{ name: '--clay', value: 'oklch(72% 0.11 75)', color: 'oklab(0.72 0.0284701 0.106252)' }];
    expect(tokenRows(live, [])[0].look).toBeUndefined();
  });

  it('groups a named colour with the colours and paints it as what the browser says it comes to', () => {
    const [row] = tokenRows([{ name: '--accent', value: 'rebeccapurple', color: 'rgb(102, 51, 153)' }], []);
    expect(row).toMatchObject({ group: 'colors', value: 'rebeccapurple', look: 'rgb(102, 51, 153)' });
  });

  it('leaves a relative colour to the browser’s own computed one', () => {
    const value = 'oklch(from #fff l c h)';
    const [row] = tokenRows([{ name: '--accent', value, color: 'oklch(1 0 0)' }], []);
    expect(row).toMatchObject({ group: 'colors', value, look: 'oklch(1 0 0)' });
  });

  it('groups a triplet a page wraps with the colours, and keeps it a triplet while it is edited', () => {
    const live = [{ name: '--primary', value: '222 47% 11%', triplet: 'hsl' as const }];
    const [row] = tokenRows(live, []);
    expect(row).toMatchObject({ group: 'colors', triplet: 'hsl', value: '222 47% 11%' });
    expect(row.look).toMatch(/^hsl\(/);
    const edits = recordToken([], { name: '--primary', from: '222 47% 11%', to: '0 100% 50%' }, ctx());
    const [edited] = tokenRows(live, edits);
    expect(edited).toMatchObject({ group: 'colors', triplet: 'hsl', value: '0 100% 50%', edited: true });
  });

  it('leaves a triplet nothing wraps where it was, and a named colour that was edited painted by its new value', () => {
    expect(tokenRows([{ name: '--x', value: '1 2 3' }], [])[0].look).toBeUndefined();
    const live = [{ name: '--accent', value: 'rebeccapurple', color: 'rgb(102, 51, 153)' }];
    const edits = recordToken([], { name: '--accent', from: 'rebeccapurple', to: '#ff0000' }, ctx());
    const [row] = tokenRows(live, edits);
    expect(row).toMatchObject({ group: 'colors', value: '#ff0000' });
    expect(row.look).toBeUndefined();
  });
});

describe('unreadableNotice', () => {
  it('names the hosts and the attribute that lets the canvas read them', () => {
    expect(unreadableNotice([])).toBe('');
    expect(unreadableNotice(['cdn.example.test'])).toContain('a stylesheet from cdn.example.test');
    expect(unreadableNotice(['a.test', 'b.test'])).toContain('stylesheets from a.test, b.test');
    expect(unreadableNotice(['a.test'])).toContain('crossorigin="anonymous"');
  });
});
