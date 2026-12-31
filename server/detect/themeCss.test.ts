import { describe, expect, it } from 'vitest';
import { cpuTime } from '../../scripts/cpuTime.ts';
import { boundedTo } from '../readBudget.ts';
import { parseThemeCss, readThemeInto, stripComments } from './themeCss.ts';

describe('stripComments', () => {
  it('removes comments in one pass, including an unterminated one', () => {
    expect(stripComments('a/* x */b/*/c*/d')).toBe('abd');
    expect(stripComments('a /* never closed')).toBe('a ');
    expect(cpuTime(() => stripComments('/*'.repeat(100_000)))).toBeLessThan(200);
  });
});

describe('parseThemeCss', () => {
  it('reads past nested blocks such as @keyframes', () => {
    expect(
      parseThemeCss(`@theme {
        --text-sm: 13px;
        @keyframes spin { to { transform: rotate(360deg); } }
        --spacing: 5px;
      }`),
    ).toEqual({ text: { sm: 13 }, spacing: 5 });
  });

  it('reads what comes straight after a nested block, as a minified theme has it', () => {
    const css = '@theme{--color-z:red;@keyframes a{from{b:c}}--text-a:1.5rem;--color-b:red}';
    expect(parseThemeCss(css)).toEqual({ colors: ['z', 'b'], text: { a: 24 } });
    expect(parseThemeCss('@theme{@keyframes a{}/* x */--spacing:4px}')).toEqual({ spacing: 4 });
  });

  it('takes one name out at little cost, so an ordinary theme with many resets stays within its own share', () => {
    const names = Array.from({ length: 300 }, (_, i) => `--color-c${i}: red;`).join('\n');
    const resets = Array.from({ length: 60 }, (_, i) => `--color-c${i}: initial;`).join('\n');
    const css = `@theme {\n${names}\n${resets}\n--text-a: 1px; --text-a: initial; }`;
    const read = boundedTo(css.length * 4 + 5000, () => parseThemeCss(css));
    expect(read.read && [read.value.colors?.length, read.value.colors?.[0], read.value.text]).toEqual([
      240,
      'c60',
      undefined,
    ]);
  });

  it('reads plain lengths and skips calc(), var() and comments', () => {
    expect(
      parseThemeCss(`
        /* @theme { --spacing: 99px; } */
        @theme inline {
          --spacing: calc(1rem / 4);
          --text-lg: var(--size);
          --text-xl: 22px;
        }`),
    ).toEqual({ text: { xl: 22 } });
  });

  it('reads radii by name', () => {
    expect(parseThemeCss('@theme { --radius-card: 0.75rem; --radius-xl: 14px; --radius: 5px; }')).toEqual({
      radius: { card: 12, xl: 14 },
    });
  });

  it('reads named spacing steps, apart from the --spacing unit', () => {
    expect(
      parseThemeCss(
        '@theme { --spacing: 5px; --spacing-gutter: 40px; --spacing-card: 1.5rem; --spacing-x: calc(1px * 3); }',
      ),
    ).toEqual({
      spacing: 5,
      spacingNames: { gutter: 40, card: 24 },
      spacingTokens: ['gutter', 'card', 'x'],
    });
  });

  it('reads every named spacing step whatever its value, and drops one the theme resets', () => {
    expect(parseThemeCss('@theme { --spacing-a: calc(var(--spacing) * 6); --spacing-b: var(--x); }')).toEqual({
      spacingTokens: ['a', 'b'],
    });
    expect(parseThemeCss('@theme { --spacing-a: 4px; --spacing-b: 2px; --spacing-a: initial; }')).toEqual({
      spacingNames: { b: 2 },
      spacingTokens: ['b'],
    });
    expect(parseThemeCss('@theme { --spacing-*: initial; --spacing-only: calc(1px * 3); }')).toEqual({
      noSpacing: true,
      spacingTokens: ['only'],
    });
  });

  it('reads line-height names, whatever their values', () => {
    expect(
      parseThemeCss('@theme { --leading-tight: 1.25; --leading-loose: 2rem; --leading-x: calc(1px * 3); }'),
    ).toEqual({
      leadings: ['tight', 'loose', 'x'],
    });
  });

  it('reads colour names, whatever their values', () => {
    expect(
      parseThemeCss(`@theme {
        --color-primary: oklch(0.6 0.2 250);
        --color-brand-500: #f00;
        --color-surface: var(--surface);
        --color-primary: red;
      }`),
    ).toEqual({ colors: ['primary', 'brand-500', 'surface'] });
  });
});

describe('a theme that resets names', () => {
  it('drops the names of a namespace declared before, and says Tailwind’s own are gone', () => {
    const css =
      '@theme { --color-old: red; --color-*: initial; --color-brand: blue; --radius-*: initial; --radius-card: 9px; }';
    expect(parseThemeCss(css)).toEqual({
      colors: ['brand'],
      radius: { card: 9 },
      removed: ['color-*', 'radius-*'],
    });
  });

  it('drops one name, a family of them, or everything', () => {
    expect(parseThemeCss('@theme { --color-red-*: initial; --color-lime-500: initial; --text-xs: initial; }')).toEqual({
      removed: ['color-red-*', 'color-lime-500', 'text-xs'],
    });
    const all = parseThemeCss(
      '@theme { --color-a: red; --text-b: 9px; --leading-c: 1; --*: initial; --color-z: red; }',
    );
    expect(all).toMatchObject({ colors: ['z'], removed: ['*'] });
    expect(all.text).toBeUndefined();
    expect(all.leadings).toBeUndefined();
  });

  it('clears in a later sheet what an earlier one declared', () => {
    const theme = parseThemeCss('@theme { --spacing-gutter: 40px; --leading-tight: 1; --radius-a: 3px; }');
    readThemeInto(theme, '@theme { --spacing-gutter: initial; --leading-*: initial; --radius-a: initial; }');
    expect(theme.spacingTokens ?? []).toEqual([]);
    expect(theme.spacingNames ?? {}).toEqual({});
    expect(theme.leadings).toBeUndefined();
    expect(theme.radius).toBeUndefined();
  });
});

describe('a theme that takes spacing away', () => {
  it('says there is no unit, until one is set again', () => {
    for (const reset of ['--spacing-*', '--spacing', '--*'])
      expect(parseThemeCss(`@theme { ${reset}: initial; }`).noSpacing, reset).toBe(true);
    expect(parseThemeCss('@theme { --spacing-gutter: initial; }').noSpacing).toBeUndefined();
    expect(parseThemeCss('@theme { --spacing-*: initial; --spacing: 2px; }')).toEqual({ spacing: 2 });
    expect(parseThemeCss('@theme { --spacing-*: initial; --spacing: calc(1rem / 8); }')).toEqual({});
  });
});

describe('shadows of a theme', () => {
  it('keeps `--shadow-*` values as written, on one line, and `initial` takes them away', () => {
    const theme = parseThemeCss(`@theme {
      --shadow-card: 0 1px 2px rgb(0 0 0 / 0.1),
        0 0 0 1px red;
    }`);
    expect(theme.shadows).toEqual({ card: '0 1px 2px rgb(0 0 0 / 0.1), 0 0 0 1px red' });
    const reset = parseThemeCss('@theme { --shadow-a: 0 1px red; --shadow-*: initial; }');
    expect(reset.shadows).toBeUndefined();
    expect(reset.removed).toContain('shadow-*');
  });
});
