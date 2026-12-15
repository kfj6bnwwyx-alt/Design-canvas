import { describe, expect, it } from 'vitest';
import {
  isBalanced,
  isProjectPath,
  isRootSelector,
  isTokenValue,
  tokenUse,
  tokenValueProblem,
  typedToken,
} from './tokens.ts';

describe('tokenUse', () => {
  it('reads the token a value is, when the whole of it is one var()', () => {
    expect(tokenUse('var(--surface)')).toEqual({ name: '--surface', value: 'var(--surface)' });
    expect(tokenUse('  var( --card-pad )  ')).toEqual({ name: '--card-pad', value: 'var(--card-pad)' });
    expect(tokenUse('var(--gap, 4px)', true)).toEqual({ name: '--gap', value: 'var(--gap, 4px)' });
    expect(tokenUse('var(--c, rgb(1, 2, 3))', true)?.name).toBe('--c');
  });

  it('is nothing for a value that is more than one var() or is not one', () => {
    for (const v of [
      'calc(var(--spacing) * 4)',
      'var(--a) var(--b)',
      'var(--a)var(--b)',
      '4px',
      'var(--a',
      'var(--a))',
      'var(--tw-ring)',
      'var(--a b)',
      'var(--a;b)',
      'var(--a, 1px)',
      'var(--a,)',
      'var(a)',
    ]) {
      expect(tokenUse(v), v).toBeNull();
    }
  });

  it('reads a typed name as the token it names', () => {
    expect(typedToken('--card-pad')).toBe('--card-pad');
    expect(typedToken(' var(--card-pad) ')).toBe('--card-pad');
    expect(typedToken('card-pad')).toBeNull();
    expect(typedToken('var(--x, 1px)')).toBeNull();
    expect(typedToken('16')).toBeNull();
  });
});

describe('isBalanced', () => {
  it('accepts brackets and quotes that close in order', () => {
    for (const v of ['calc(1px + 2px)', 'rgb(1, 2, 3)', 'a(b[c](d))', '"a (b"', "'it''s'", 'Georgia, serif', '']) {
      expect(isBalanced(v), v).toBe(true);
    }
  });

  it('refuses one left open, closed by the wrong kind, closed too often, or a quote that never ends', () => {
    for (const v of ['calc(1px', 'rgb(1,2,3', 'a[b', '(]', '[)', ')', 'a)', '"abc', "it's", 'f("a)']) {
      expect(isBalanced(v), v).toBe(false);
    }
  });
});

describe('tokenValueProblem', () => {
  it('says why, and nothing for a value that will do', () => {
    expect(tokenValueProblem('  ')).toBe('Type a value.');
    expect(tokenValueProblem('x'.repeat(501))).toMatch(/longer than 500/);
    expect(tokenValueProblem('red; color: blue')).toMatch(/can’t hold/);
    expect(tokenValueProblem('calc(1px')).toMatch(/isn’t closed/);
    expect(tokenValueProblem('0 1px 2px rgba(0, 0, 0, 0.2)')).toBeNull();
  });

  it('is what isTokenValue goes by', () => {
    expect(isTokenValue('calc(1px')).toBe(false);
    expect(isTokenValue('url(x)')).toBe(false);
    for (const fetching of [
      'src("x")',
      'image("x")',
      '-webkit-image-set("x" 1x)',
      'cross-fade(a, b)',
      'element(#a)',
      'URL (x)',
    ])
      expect(isTokenValue(fetching)).toBe(false);
    expect(isTokenValue('linear-gradient(red, blue)')).toBe(true);
    expect(isTokenValue('var(--a, 1px)')).toBe(true);
    expect(isTokenValue(3)).toBe(false);
  });
});

describe('isRootSelector', () => {
  it('takes the root by either name, alone or in a list', () => {
    for (const s of [
      ':root',
      'html',
      ':root, :host',
      ' HTML ',
      '.a, :root',
      ':root, [data-theme=light]',
      'html, body',
    ]) {
      expect(isRootSelector(s), s).toBe(true);
    }
  });

  it('leaves out anything else, a theme’s class included', () => {
    for (const s of ['.dark', 'html.dark', 'body', ':host', ':root .a', '*', '[data-theme=dark]']) {
      expect(isRootSelector(s), s).toBe(false);
    }
  });
});

describe('isProjectPath', () => {
  it('accepts a relative path inside the project', () => {
    for (const p of ['tokens.css', 'src/styles/app.css', 'a/b.c/d.css']) expect(isProjectPath(p), p).toBe(true);
  });

  it('refuses an absolute one, one that leaves the project, a backslash, a drive and the odd', () => {
    for (const p of ['/etc/passwd', '../x.css', 'a/../../x', 'a\\b.css', 'C:/x.css', '', 'a\0b', 'x'.repeat(301), 5]) {
      expect(isProjectPath(p), String(p)).toBe(false);
    }
  });
});
