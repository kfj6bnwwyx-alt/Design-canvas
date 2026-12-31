import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../../src/model/board.ts';
import { formatEditId, recordChange, type TrackedEdit } from '../../src/model/edits.ts';
import { recordToken } from '../../src/model/tokenEdits.ts';
import type { ElementEdit } from '../../src/shared/edit.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import { editsFor, safeMedia, safeProperty, safeSelector, safeValue, unsentStyle } from './unsentCss.ts';

const el = (selector: string, page = '/') =>
  ({ id: 'p1', selector, classes: 'h', text: 'Hi', html: '<div></div>', page }) as ElementSnapshot;
const ctx = { framework: 'react' as const, css: 'none' as const, idFor: () => formatEditId(1, 'tst0') };
const pair = (to: string) => ({ from: '0px', to });

function edit(selector: string, prop: string, to: string, scope: { breakpoint: string; media: string } | null = null) {
  return recordChange([], el(selector), prop, pair(to), pair(to), ctx, scope, 'f_home')[0];
}

const home = { id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;

describe('unsentStyle', () => {
  it('keeps the rules for inside a web component apart, together for each shadow root', () => {
    const style = unsentStyle(
      [
        edit('x-card >>> .price', 'gap', '4px'),
        edit('x-card >>> x-tag:nth-of-type(2) >>> b', 'gap', '6px'),
        edit('x-card >>> p', 'gap', '8px'),
      ],
      home,
    );
    expect(style).toMatchObject({ css: '', changes: 0, shadowChanges: 3 });
    expect(style.shadow).toEqual([
      { hosts: ['x-card'], css: '.price { gap: 4px !important; }\np { gap: 8px !important; }' },
      { hosts: ['x-card', 'x-tag:nth-of-type(2)'], css: 'b { gap: 6px !important; }' },
    ]);
  });

  it('writes each change as a rule that wins over the page’s own', () => {
    const { css, changes } = unsentStyle([edit('main > .h', 'padding-top', '16px')], home);
    expect(css).toBe('main > .h { padding-top: 16px !important; }');
    expect(changes).toBe(1);
  });

  it('keeps a change for one breakpoint inside its media query', () => {
    const scope = { breakpoint: 'Tablet', media: '(min-width: 768px) and (max-width: 1279px)' };
    expect(unsentStyle([edit('.h', 'gap', '8px', scope)], home).css).toBe(
      '@media (min-width: 768px) and (max-width: 1279px) { .h { gap: 8px !important; } }',
    );
  });

  it('is the edits of this screen’s page only, and none for a variant, a version not chosen or another group', () => {
    const other = { ...edit('.h', 'gap', '8px') };
    other.edit = {
      ...other.edit,
      element: { ...(other.edit as ElementEdit).element, page: '/pricing' },
    } as ElementEdit;
    const variantOnly: TrackedEdit = { ...edit('.v', 'gap', '8px'), group: 'v1' };
    const notChosen: TrackedEdit = { ...edit('.n', 'gap', '8px'), notChosen: true };
    const mine = edit('.h', 'gap', '4px');
    expect(editsFor([other, variantOnly, notChosen, mine], home)).toEqual([mine]);
    expect(editsFor([mine], { ...home, variant: { name: 'B', of: 'f_other' } })).toEqual([]);
  });

  it('leaves out what could end a rule, load something or reach into a shadow root', () => {
    expect(unsentStyle([edit('.h', 'color', 'red; } body { display: none')], home).css).toBe('');
    expect(unsentStyle([edit('.h', 'background-image', 'url(https://example.test/x.png)')], home).css).toBe('');
    expect(unsentStyle([edit('.h}body{x:y', 'gap', '4px')], home).css).toBe('');
    expect(unsentStyle([edit('my-host >>> .h}body{x:y', 'gap', '4px')], home).shadow).toEqual([]);
    expect(
      unsentStyle([edit('.h', 'gap', '4px', { breakpoint: 'x', media: '(min-width: 1px) { body { x: y }' })], home).css,
    ).toBe('');
  });
});

function token(name: string, to: string, selector?: string): TrackedEdit {
  return recordToken([], { name, selector, from: 'red', to }, ctx)[0];
}

describe('unsentStyle, with token edits', () => {
  it('writes each on the root, or on the rule the edit names, the base ones first', () => {
    const style = unsentStyle([token('--brand', '#111111', '.dark'), token('--brand', '#222222')], home);
    expect(style.css).toBe(':root { --brand: #222222 !important; }\n.dark { --brand: #111111 !important; }');
    expect(style).toMatchObject({ changes: 2, tokens: 2 });
  });

  it('gives a picture the token values apart, so the canvas’s preview can hold a base one back under a theme', () => {
    const element = edit('.h', 'gap', '4px');
    const style = unsentStyle([token('--brand', '#111111', '.dark'), token('--brand', '#222222'), element], home);
    expect(style.elementCss).toBe('.h { gap: 4px !important; }');
    expect(style.tokenValues).toEqual([
      { name: '--brand', value: '#222222' },
      { name: '--brand', value: '#111111', selector: '.dark' },
    ]);
  });

  it('shows a token on every page, and on no variant', () => {
    const edit = token('--brand', '#111111');
    expect(editsFor([edit], { ...home, path: '/pricing' })).toEqual([edit]);
    expect(editsFor([edit], { ...home, variant: { name: 'B', of: 'f_other' } })).toEqual([]);
  });

  it('leaves out a value or a selector that could end a rule, or swallow the next', () => {
    const bad = (value: string, selector?: string) => {
      const edit = token('--brand', '#111111', selector);
      edit.values['--brand|'] = { from: 'red', to: value };
      return edit;
    };
    const scoped = (selector: string) => {
      const edit = token('--brand', '#111111', '.dark');
      (edit.edit as { token: { selector: string } }).token.selector = selector;
      return edit;
    };
    const edits = [
      bad('red; } body { display: none'),
      bad('url(https://example.test/x.png)'),
      bad('calc(1px'),
      scoped('.a} body{x:y'),
      scoped(':not(.a'),
      scoped('[data-x="'),
    ];
    expect(unsentStyle(edits, home)).toMatchObject({ css: '', changes: 0, tokens: 0 });
  });
});

describe('what is safe to write', () => {
  it('takes plain properties, values, selectors and media queries', () => {
    expect(safeProperty('padding-top')).toBe(true);
    expect(safeProperty('padding-top: 1px')).toBe(false);
    expect(safeValue('calc(1rem + 2px)')).toBe(true);
    expect(safeValue('var(--space-4)')).toBe(true);
    expect(safeValue('')).toBe(false);
    expect(safeValue('1px !important')).toBe(false);
    expect(safeSelector('body > main.page > button.cta:nth-child(2)')).toBe(true);
    expect(safeSelector('a[href="/x"]')).toBe(true);
    expect(safeMedia('(min-width: 768px)')).toBe(true);
    expect(safeMedia('screen and (max-width: 10px) { x')).toBe(false);
  });
});

describe('border and shadow changes', () => {
  it('writes a whole-border width and a shadow of two layers as rules', () => {
    const shadow = '0px 1px 2px 0px rgba(0, 0, 0, 0.1), 0px 0px 0px 1px rgb(0 0 0 / 0.05)';
    const { css } = unsentStyle([edit('.h', 'border-width', '2px'), edit('.h', 'box-shadow', shadow)], home);
    expect(css).toBe(`.h { border-width: 2px !important; }\n.h { box-shadow: ${shadow} !important; }`);
  });
});

describe('a token the project has not got yet', () => {
  it('is declared on the root', () => {
    const list = recordToken(
      [],
      { name: '--clay', from: '', to: 'oklch(0.72 0.11 75)', added: true },
      { framework: 'react', css: 'none', idFor: () => formatEditId(1, 'tst0') },
    );
    expect(unsentStyle(list, home).css).toBe(':root { --clay: oklch(0.72 0.11 75) !important; }');
  });
});
