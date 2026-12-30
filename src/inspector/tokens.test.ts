// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_TOKENS } from '../shared/tokens.ts';
import { isOwnSheet } from './embedShield.ts';
import { declaredTokenNames, readTokenReport, readTokens, rootDeclarations, TokenPreview } from './tokens.ts';

// happy-dom can't hold a colour the way a browser does; the real resolution is in e2e/tokens.spec.ts.
vi.mock('./colorTokens.ts', async (original) => ({
  ...(await original<typeof import('./colorTokens.ts')>()),
  resolveColor: () => null,
}));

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

const declared = (css: string) => {
  page(css);
  const [sheet] = Array.from(document.styleSheets);
  return [...rootDeclarations(sheet.cssRules)];
};

describe('rootDeclarations', () => {
  it('lists the custom properties of root rules with their text, in the order declared, and nothing else they hold', () => {
    expect(
      declared(':root { --brand: #123456; color: red; --gap: 4px } html { --font: serif } .card { --local: 1px }'),
    ).toEqual([
      ['--brand', '#123456'],
      ['--gap', '4px'],
      ['--font', 'serif'],
    ]);
  });

  it('keeps the last text a token is declared with, and a theme’s own rule is not a declaration', () => {
    expect(declared(':root { --brand: var(--blue) } .dark { --brand: #000 } html { --brand: #123 }')).toEqual([
      ['--brand', '#123'],
    ]);
  });

  it('takes a selector list that names the root', () => {
    expect(declared(':root, [data-theme=light] { --a: 1 } html, body { --b: 2 } :root, :host { --c: 3 }')).toEqual([
      ['--a', '1'],
      ['--b', '2'],
      ['--c', '3'],
    ]);
  });

  // happy-dom drops `@layer`, which Tailwind 4 writes its theme in, so this stands in for it: a block that holds rules
  // and is no media query. The browser flow (e2e/tokens.spec.ts) reads a real layer.
  it('looks inside a block of rules that holds for every window, and not inside a media query', () => {
    expect(
      declared(
        '@supports (a: b) { :root, :host { --color-x: red } } @media (min-width: 1px) { :root { --wide: 1px } }',
      ),
    ).toEqual([['--color-x', 'red']]);
  });

  it('stops at its budget, so a huge sheet is never read without end', () => {
    page(`${Array.from({ length: 50 }, (_, i) => `:root { --t${i}: ${i} }`).join('\n')}`);
    const [sheet] = Array.from(document.styleSheets);
    expect(rootDeclarations(sheet.cssRules, new Map(), { rules: 10 }).size).toBe(10);
  });
});

describe('declaredTokenNames', () => {
  it('is the names alone', () => {
    page(':root { --a: 1; --b: 2 }');
    expect([...declaredTokenNames(document)]).toEqual(['--a', '--b']);
  });
});

describe('readTokenReport', () => {
  const declare = (count: number) =>
    page(`:root { ${Array.from({ length: count }, (_, i) => `--t${i}: ${i}px`).join('; ')} }`);

  it('says nothing was left out for a page under the cap', () => {
    declare(3);
    expect(readTokenReport(document)).toMatchObject({
      omitted: 0,
      tokens: [{ name: '--t0' }, { name: '--t1' }, { name: '--t2' }],
    });
  });

  it('keeps the first MAX_TOKENS and counts the rest', () => {
    declare(MAX_TOKENS + 7);
    const report = readTokenReport(document);
    expect(report.tokens).toHaveLength(MAX_TOKENS);
    expect(report.tokens[MAX_TOKENS - 1].name).toBe(`--t${MAX_TOKENS - 1}`);
    expect(report.omitted).toBe(7);
  });

  it('does not count what a read would have left out anyway', () => {
    page(
      `:root { ${Array.from({ length: MAX_TOKENS }, (_, i) => `--t${i}: 1px`).join('; ')}; --tw-x: 1; --bg: url(a.png) }`,
    );
    expect(readTokenReport(document).omitted).toBe(0);
  });
});

describe('readTokens', () => {
  it('gives each token with what the page computes it to, without Tailwind’s own variables', () => {
    page(':root { --brand: #123456; --gap: 4px; --tw-ring: 0 } .dark { --brand: #ffffff }');
    expect(readTokens(document)).toEqual([
      { name: '--brand', value: '#123456', themes: [{ selector: '.dark', declared: '#ffffff', applies: false }] },
      { name: '--gap', value: '4px' },
    ]);
  });

  it('carries the declaration’s own text when it differs from the computed value', () => {
    page(':root { --blue: #3b82f6; --brand: var(--blue) }');
    const brand = readTokens(document).find((t) => t.name === '--brand');
    expect(brand?.declared).toBe('var(--blue)');
  });

  it('leaves out a token whose value could not be one a token edit carries', () => {
    page(':root { --bg: url(x.png); --ok: 1px }');
    expect(readTokens(document).map((t) => t.name)).toEqual(['--ok']);
  });

  it('is empty for a page that declares none', () => {
    page('.a { color: red }');
    expect(readTokens(document)).toEqual([]);
  });
});

describe('TokenPreview', () => {
  const rules = () =>
    document.adoptedStyleSheets
      .filter(isOwnSheet)
      .flatMap((s) => [...s.cssRules].map((r) => r.cssText))
      .join(' ');

  it('ends the transitions a value starts anywhere on the page', () => {
    page(':root { --brand: #111 }');
    const started = { transitionProperty: 'color', cancel: vi.fn() };
    const running = { transitionProperty: 'color', cancel: vi.fn() };
    let written = false;
    const was = document.getAnimations;
    document.getAnimations = (() => (written ? [running, started] : [running])) as never;
    const original = CSSStyleDeclaration.prototype.setProperty;
    const spy = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty').mockImplementation(function (
      this: CSSStyleDeclaration,
      ...args
    ) {
      written = true;
      return original.apply(this, args);
    });
    try {
      new TokenPreview(document).set('--brand', '#222');
      expect(started.cancel).toHaveBeenCalled();
      expect(running.cancel).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      document.getAnimations = was;
    }
  });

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

  it('refuses a value with a bracket left open, and a later token still shows', () => {
    const preview = new TokenPreview(document);
    expect(preview.set('--a', 'calc(1px')).toBe(false);
    expect(preview.set('--b', 'rgb(1,2,3')).toBe(false);
    expect(preview.set('--c', '2px')).toBe(true);
    expect(rules()).toMatch(/--c: 2px/);
  });

  it('never joins a value into rule text: one token’s value cannot take another’s with it', () => {
    const preview = new TokenPreview(document);
    preview.set('--first', '1px');
    preview.set('--second', '2px');
    expect(rules()).toMatch(/--first: 1px/);
    expect(rules()).toMatch(/--second: 2px/);
    expect(document.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(1);
  });

  it('puts its sheet back when the page replaces the document’s adopted sheets', () => {
    const preview = new TokenPreview(document);
    preview.set('--brand', '#ff0000');
    document.adoptedStyleSheets = [];
    expect(rules()).toBe('');
    preview.refresh();
    expect(rules()).toMatch(/--brand: #ff0000/);
  });

  it('does not show anything after a refresh when no token is shown', () => {
    const preview = new TokenPreview(document);
    preview.set('--brand', '#ff0000');
    preview.set('--brand', null);
    preview.refresh();
    expect(document.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(0);
  });
});
