// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isOwnSheet } from './embedShield.ts';
import { isRootSelector, previewCss, readTokens, rootTokenNames, TokenPreview } from './tokens.ts';

function page(css: string): void {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.adoptedStyleSheets = [];
});
afterEach(() => {
  document.head.innerHTML = '';
});

describe('isRootSelector', () => {
  it('takes the root by either name, alone or in a list', () => {
    for (const s of [':root', 'html', ':root, :host', ' HTML ', '.a, :root']) expect(isRootSelector(s), s).toBe(true);
  });

  it('leaves out anything else, a theme’s class included', () => {
    for (const s of ['.dark', 'html.dark', 'body', ':host', ':root .a', '*']) expect(isRootSelector(s), s).toBe(false);
  });
});

describe('rootTokenNames', () => {
  it('lists the custom properties of root rules, in the order declared, and nothing else they hold', () => {
    page(':root { --brand: #123456; color: red; --gap: 4px } html { --font: serif } .card { --local: 1px }');
    const [sheet] = Array.from(document.styleSheets);
    expect([...rootTokenNames(sheet.cssRules)]).toEqual(['--brand', '--gap', '--font']);
  });

  // happy-dom drops `@layer`, which Tailwind 4 writes its theme in, so this stands in for it: a block that holds rules
  // and is no media query. The browser flow (e2e/tokens.spec.ts) reads a real layer.
  it('looks inside a block of rules that holds for every window, and not inside a media query', () => {
    page('@supports (a: b) { :root, :host { --color-x: red } } @media (min-width: 1px) { :root { --wide: 1px } }');
    const [sheet] = Array.from(document.styleSheets);
    expect([...rootTokenNames(sheet.cssRules)]).toEqual(['--color-x']);
  });
});

describe('readTokens', () => {
  it('gives each token with what the page computes it to, without Tailwind’s own variables', () => {
    page(':root { --brand: #123456; --gap: 4px; --tw-ring: 0 } .dark { --brand: #ffffff }');
    expect(readTokens(document)).toEqual([
      { name: '--brand', value: '#123456' },
      { name: '--gap', value: '4px' },
    ]);
  });

  it('is empty for a page that declares none', () => {
    page('.a { color: red }');
    expect(readTokens(document)).toEqual([]);
  });
});

describe('previewCss', () => {
  it('writes one root rule, each token important so a theme’s own rule is outranked', () => {
    expect(previewCss(new Map([['--brand', 'red']]))).toBe(':root {\n  --brand: red !important;\n}');
    expect(previewCss(new Map())).toBe('');
  });
});

describe('TokenPreview', () => {
  const rules = () =>
    document.adoptedStyleSheets
      .filter(isOwnSheet)
      .flatMap((s) => [...s.cssRules].map((r) => r.cssText))
      .join(' ');

  it('adopts a sheet of the canvas’s own while a token is shown, and none once all are taken away', () => {
    const preview = new TokenPreview(document);
    expect(preview.set('--brand', '#ff0000')).toBe(true);
    expect(rules()).toMatch(/--brand: #ff0000 !important/);
    preview.set('--gap', '8px');
    expect(rules()).toMatch(/--gap: 8px/);
    preview.set('--brand', null);
    preview.set('--gap', null);
    expect(document.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(0);
  });

  it('keeps its sheet out of what a read of the page’s tokens sees', () => {
    page(':root { --brand: #123456 }');
    new TokenPreview(document).set('--other', '1px');
    expect(readTokens(document).map((t) => t.name)).toEqual(['--brand']);
  });

  it('refuses a name or a value that would not stay one declaration', () => {
    const preview = new TokenPreview(document);
    for (const [name, value] of [
      ['brand', 'red'],
      ['--a;b', 'red'],
      ['--brand', 'red; background: url(x)'],
      ['--brand', 'red } body { display: none'],
      ['--brand', 'red !important'],
      ['--brand', ''],
    ] as const) {
      expect(preview.set(name, value), `${name}: ${value}`).toBe(false);
    }
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });
});
