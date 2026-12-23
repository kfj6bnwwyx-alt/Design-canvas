// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { tripletUses } from './colorTokens.ts';
import { readTokenReport } from './tokens.ts';

function page(css: string): void {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
}

const sheets = () => Array.from(document.styleSheets);

beforeEach(() => {
  document.head.innerHTML = '';
  document.adoptedStyleSheets = [];
});

describe('tripletUses', () => {
  // happy-dom drops `oklch(var())` and `@layer`; the browser flow in e2e/tokens.spec.ts has both.
  it('finds the function a page wraps a token in, with the alpha name too, in a rule and a media query', () => {
    page(`
      :root { --primary: 222 47% 11%; --edge: 34, 139, 34; --tint: 10 20% 30% }
      .a { color: hsl(var(--primary)); border-color: rgba(var(--edge)) }
      @media (min-width: 1px) { .c { color: hsla(var(--tint)) } }
    `);
    const found = tripletUses(sheets(), new Set(['--primary', '--edge', '--tint']));
    expect(Object.fromEntries(found)).toEqual({ '--primary': 'hsl', '--edge': 'rgb', '--tint': 'hsl' });
  });

  // Plain objects for the rules: happy-dom drops a declaration that holds `lab(var())`.
  it('finds lab(), lch() and hwb() too, and keeps oklab() apart from lab()', () => {
    const uses = ['lab(var(--a))', 'lch(var(--b) / 0.5)', 'hwb(var(--c))', 'oklab(var(--d))'];
    const cssRules = uses.map((use) => ({ style: {}, cssText: `.x { color: ${use} }` }));
    const sheet = { cssRules } as unknown as CSSStyleSheet;
    const found = tripletUses([sheet], new Set(['--a', '--b', '--c', '--d']));
    expect(Object.fromEntries(found)).toEqual({ '--a': 'lab', '--b': 'lch', '--c': 'hwb', '--d': 'oklab' });
  });

  it('leaves out a token the page never wraps, one it wraps in two functions, and names it was not asked about', () => {
    page(
      ':root { --a: 1 2 3; --b: 1 2 3 } .x { color: hsl(var(--a)) } .y { color: rgb(var(--a)) } .z { margin: var(--b) }',
    );
    expect([...tripletUses(sheets(), new Set(['--a', '--b']))]).toEqual([]);
    page('.w { color: hsl(var(--other)) }');
    expect([...tripletUses(sheets(), new Set(['--a']))]).toEqual([]);
  });

  it('stops after the rules it was allowed', () => {
    page('.a { color: red } .b { color: hsl(var(--a)) }');
    expect(tripletUses(sheets(), new Set(['--a']), 1).size).toBe(0);
    expect(tripletUses(sheets(), new Set(['--a']), 2).size).toBe(1);
  });
});

describe('readTokenReport and colours', () => {
  const colorOf = (_doc: Document, value: string) => (value === 'rebeccapurple' ? 'rgb(102, 51, 153)' : null);

  it('says what a named colour comes to, and leaves a size, a keyword and a plain colour alone', () => {
    page(':root { --accent: rebeccapurple; --gap: 4px; --font: serif; --brand: #123456 }');
    const { tokens } = readTokenReport(document, colorOf);
    expect(tokens.find((t) => t.name === '--accent')).toMatchObject({ color: 'rgb(102, 51, 153)' });
    for (const name of ['--gap', '--font', '--brand']) {
      expect(tokens.find((t) => t.name === name)?.color, name).toBeUndefined();
    }
  });

  it('marks a triplet only when the page wraps it in a colour function', () => {
    page(':root { --primary: 222 47% 11%; --pad: 1 2 3 } .a { color: hsl(var(--primary)) } .b { margin: var(--pad) }');
    const { tokens } = readTokenReport(document, colorOf);
    expect(tokens.find((t) => t.name === '--primary')?.triplet).toBe('hsl');
    expect(tokens.find((t) => t.name === '--pad')?.triplet).toBeUndefined();
    expect(tokens.find((t) => t.name === '--primary')?.color).toBeUndefined();
  });
});
