// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isOwnSheet } from './embedShield.ts';
import { readTokenReport, TokenPreview } from './tokens.ts';
import { themeDeclarations } from './tokenThemes.ts';

vi.mock('./colorTokens.ts', async (original) => ({
  ...(await original<typeof import('./colorTokens.ts')>()),
  resolveColor: () => null,
}));

const page = (css: string) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
};

const root = document.documentElement;
const previews: TokenPreview[] = [];
const made = () => {
  const preview = new TokenPreview(document);
  previews.push(preview);
  return preview;
};

beforeEach(() => {
  document.head.innerHTML = '';
  document.adoptedStyleSheets = [];
  root.className = '';
  root.removeAttribute('data-theme');
});
afterEach(() => {
  for (const preview of previews.splice(0)) preview.dispose();
  document.head.innerHTML = '';
  root.className = '';
  root.removeAttribute('data-theme');
});

const THEMES =
  ':root { --brand: #1f6feb; --gap: 4px } .dark { --brand: #58a6ff } [data-theme=sepia] { --brand: #aa8844 }';

describe('themeDeclarations', () => {
  it('lists the declarations under a selector the root matches now, with that selector and its text', () => {
    page(THEMES);
    root.classList.add('dark');
    const found = themeDeclarations(document);
    expect(found.get('--brand')).toEqual([{ selector: '.dark', declared: '#58a6ff', applies: true }]);
    expect(found.has('--gap')).toBe(false);
  });

  it('lists nothing for a theme that doesn’t apply, unless it is asked for by its selector', () => {
    page(THEMES);
    expect(themeDeclarations(document).size).toBe(0);
    expect(themeDeclarations(document, ['.dark']).get('--brand')).toEqual([
      { selector: '.dark', declared: '#58a6ff', applies: false },
    ]);
  });

  it('keeps the rules in the order they come, so the last that applies is the one that wins', () => {
    page(':root { --brand: red } .a { --brand: blue } .b { --brand: green }');
    root.classList.add('a', 'b');
    expect(
      themeDeclarations(document)
        .get('--brand')
        ?.map((t) => t.selector),
    ).toEqual(['.a', '.b']);
  });

  it('takes the last text a selector gives the token, and ignores a rule in a media query or one the root can’t match', () => {
    page(
      '.dark { --brand: red } .dark { --brand: blue } @media (min-width: 1px) { .dark { --brand: green } } .card .x { --brand: pink }',
    );
    root.classList.add('dark');
    expect(themeDeclarations(document, ['.card .x']).get('--brand')).toEqual([
      { selector: '.dark', declared: 'blue', applies: true },
      { selector: '.card .x', declared: 'pink', applies: false },
    ]);
  });

  it('says nothing for a selector the browser refuses to match', () => {
    page(':root { --brand: red } .ok { --brand: blue }');
    expect(() => themeDeclarations(document, ['::::', '.ok'])).not.toThrow();
  });
});

describe('readTokenReport with themes', () => {
  it('puts each token’s theme declarations on it, and leaves the field off a token no theme sets', () => {
    page(THEMES);
    root.classList.add('dark');
    const { tokens } = readTokenReport(document);
    expect(tokens.find((t) => t.name === '--brand')?.themes).toEqual([
      { selector: '.dark', declared: '#58a6ff', applies: true },
    ]);
    expect('themes' in (tokens.find((t) => t.name === '--gap') ?? {})).toBe(false);
  });

  it('asks for the scopes it is given, so an edit in a theme that isn’t showing can be read back', () => {
    page(THEMES);
    const { tokens } = readTokenReport(document, undefined, ['.dark']);
    expect(tokens.find((t) => t.name === '--brand')?.themes).toEqual([
      { selector: '.dark', declared: '#58a6ff', applies: false },
    ]);
  });
});

describe('TokenPreview in a theme', () => {
  const rules = () =>
    document.adoptedStyleSheets
      .filter(isOwnSheet)
      .flatMap((s) => [...s.cssRules].map((r) => r.cssText))
      .join(' ');

  it('shows a theme’s value only while the root matches its selector, and takes it away when it stops', () => {
    page(THEMES);
    const preview = made();
    expect(preview.set('--brand', '#ff0000', '.dark')).toBe(true);
    expect(rules()).toBe('');
    root.classList.add('dark');
    preview.refresh();
    expect(rules()).toMatch(/--brand: #ff0000 !important/);
    root.classList.remove('dark');
    preview.refresh();
    expect(rules()).toBe('');
  });

  it('follows the root’s class by itself', async () => {
    page(THEMES);
    const preview = made();
    preview.set('--brand', '#ff0000', '.dark');
    root.classList.add('dark');
    await vi.waitFor(() => expect(rules()).toMatch(/--brand: #ff0000/));
    root.classList.remove('dark');
    await vi.waitFor(() => expect(rules()).toBe(''));
  });

  it('gives the theme’s value over the base value while it applies, and the base value again after', () => {
    page(THEMES);
    const preview = made();
    preview.set('--brand', '#00ff00');
    preview.set('--brand', '#ff0000', '.dark');
    expect(rules()).toMatch(/--brand: #00ff00/);
    root.classList.add('dark');
    preview.refresh();
    expect(rules()).toMatch(/--brand: #ff0000/);
    expect(rules()).not.toMatch(/#00ff00/);
    root.classList.remove('dark');
    preview.refresh();
    expect(rules()).toMatch(/--brand: #00ff00/);
  });

  it('hides a base value under a theme that sets the token again and applies, as the page’s own rules do', () => {
    page(THEMES);
    const preview = made();
    preview.set('--brand', '#00ff00');
    root.classList.add('dark');
    preview.refresh();
    expect(rules()).toBe('');
    root.classList.remove('dark');
    preview.refresh();
    expect(rules()).toMatch(/--brand: #00ff00/);
  });

  it('shows a base value for a token no theme sets, in every theme', () => {
    page(THEMES);
    const preview = made();
    preview.set('--gap', '8px');
    root.classList.add('dark');
    preview.refresh();
    expect(rules()).toMatch(/--gap: 8px/);
  });

  it('takes a theme’s value away on its own, leaving the base one, and clears the sheet when none is left', () => {
    page(THEMES);
    const preview = made();
    root.classList.add('dark');
    preview.set('--brand', '#ff0000', '.dark');
    preview.set('--gap', '9px');
    preview.set('--brand', null, '.dark');
    expect(rules()).not.toMatch(/--brand/);
    expect(rules()).toMatch(/--gap: 9px/);
    preview.set('--gap', null);
    expect(document.adoptedStyleSheets.filter(isOwnSheet)).toHaveLength(0);
  });

  it('refuses a selector that would not stay a selector, and a value the browser doesn’t accept in one', () => {
    const preview = made();
    for (const selector of ['', '.a { x: y }', '.a;', '/* */', 'a'.repeat(121)]) {
      expect(preview.set('--brand', '#fff', selector), selector).toBe(false);
    }
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });

  it('never builds rule text from the selector: the sheet keeps its one fixed rule', () => {
    page(THEMES);
    const preview = made();
    root.classList.add('dark');
    preview.set('--brand', '#ff0000', '.dark');
    const [sheet] = document.adoptedStyleSheets.filter(isOwnSheet);
    expect([...sheet.cssRules].map((r) => (r as CSSStyleRule).selectorText)).toEqual([':root']);
  });
});
