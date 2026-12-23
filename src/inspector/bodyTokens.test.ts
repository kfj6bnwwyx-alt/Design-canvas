// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bodyWinner, byBodyCascade, matchesBody } from './bodyTokens.ts';
import { isOwnSheet } from './embedShield.ts';
import { readTokenReport, TokenPreview } from './tokens.ts';

vi.mock('./colorTokens.ts', async (original) => ({
  ...(await original<typeof import('./colorTokens.ts')>()),
  resolveColor: () => null,
}));

const page = (css: string) => {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
};
const previews: TokenPreview[] = [];
const made = () => {
  const preview = new TokenPreview(document);
  previews.push(preview);
  return preview;
};
const read = () => readTokenReport(document).tokens;
const token = (name: string) => read().find((t) => t.name === name);
/** What the canvas's sheet sets on its root rule and on its body rule. */
const sheetValues = (name: string) => {
  const sheet = document.adoptedStyleSheets.find(isOwnSheet);
  return Array.from(sheet?.cssRules ?? []).map((r) => (r as CSSStyleRule).style.getPropertyValue(name));
};

beforeEach(() => {
  document.head.innerHTML = '';
  document.adoptedStyleSheets = [];
  document.body.className = '';
  document.documentElement.className = '';
});
afterEach(() => {
  for (const preview of previews.splice(0)) preview.dispose();
  document.head.innerHTML = '';
  document.body.className = '';
});

const CSS = ':root { --brand: #111111; --gap: 4px } body { --brand: #222222 } body.night { --brand: #333333 }';

describe('matchesBody', () => {
  it('is the body by its own rules, never by the universal selector or a refused one', () => {
    document.body.className = 'night';
    for (const s of ['body', 'body.night', '.night', 'html, body', 'html body']) {
      expect(matchesBody(document, s), s).toBe(true);
    }
    for (const s of ['*', '*, ::before', ':root', '.day', 'body .x', '::nope(']) {
      expect(matchesBody(document, s), s).toBe(false);
    }
  });
});

describe('the body’s cascade', () => {
  it('takes the heaviest matching rule, whatever order they are written in', () => {
    document.body.className = 'night';
    expect(bodyWinner(document, ['body.night', 'body'])).toBe('body.night');
    expect(bodyWinner(document, ['body.day'])).toBeUndefined();
  });

  it('puts the root’s themes first, then the body’s from weakest to strongest', () => {
    const of = (selector: string, body?: true) => ({ selector, declared: 'red', applies: true, ...(body && { body }) });
    const list = [of('body.night', true), of('.dark'), of('body', true)];
    document.body.className = 'night';
    expect(byBodyCascade(document, list).map((t) => t.selector)).toEqual(['.dark', 'body', 'body.night']);
  });
});

describe('a token the body declares', () => {
  it('is read with the body’s value, the root’s text kept beside the body’s rules', () => {
    page(CSS);
    const seen = token('--brand');
    expect(seen?.value).toBe('#222222');
    expect(seen?.declared).toBe('#111111');
    expect(seen?.themes).toEqual([
      { selector: 'body', declared: '#222222', applies: true, body: true },
      { selector: 'body.night', declared: '#333333', applies: false, body: true },
    ]);
  });

  it('is listed when only the body has it, and follows a class on the body', () => {
    page('body { --only: 1px } body.night { --only: 2px }');
    expect(token('--only')?.value).toBe('1px');
    document.body.className = 'night';
    expect(token('--only')?.value).toBe('2px');
    expect(token('--only')?.themes?.at(-1)?.selector).toBe('body.night');
  });

  it('leaves a token the body doesn’t declare to the root', () => {
    page(CSS);
    expect(token('--gap')?.value).toBe('4px');
    expect(token('--gap')?.themes).toBeUndefined();
  });

  it('is previewed on the body while the body’s rule is in force, and on the root only where the root matches', () => {
    page(CSS);
    const preview = made();
    preview.set('--brand', '#ff0000', 'body');
    expect(sheetValues('--brand')).toEqual(['', '#ff0000']);
    // The page's heavier rule takes over in the night: the value for `body` is no longer what the page shows.
    document.body.className = 'night';
    preview.refresh();
    // Nothing left to show, so the sheet is off the page.
    expect(sheetValues('--brand')).toEqual([]);
    preview.set('--brand', '#00ff00', 'body.night');
    expect(sheetValues('--brand')).toEqual(['', '#00ff00']);
  });

  it('shows an `html, body` rule on both', () => {
    page('html, body { --both: 1px }');
    made().set('--both', '9px', 'html, body');
    expect(sheetValues('--both')).toEqual(['9px', '9px']);
  });

  it('never reaches the body for a base edit', () => {
    page(CSS);
    made().set('--brand', '#ff0000');
    expect(sheetValues('--brand')).toEqual(['#ff0000', '']);
  });
});
