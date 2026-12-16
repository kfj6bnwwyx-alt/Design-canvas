import { describe, expect, it } from 'vitest';
import { cpuTime } from '../../scripts/cpuTime.ts';
import { parseThemeCss, stripComments } from './themeCss.ts';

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
