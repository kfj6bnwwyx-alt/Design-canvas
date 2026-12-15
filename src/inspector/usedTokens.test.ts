// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markOwnSheet } from './embedShield.ts';
import { clearUsedTokenCache, type Env, KEEP_MS, MAX_RULES, usedTokens } from './usedTokens.ts';

function page(css: string, body = ''): void {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  document.body.innerHTML = body;
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.adoptedStyleSheets = [];
  clearUsedTokenCache();
});
afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

/** A page's own cascade can't be run here: `holds` says, as the browser's probe does, which `var()` the value comes to. */
const used = (e: Element, env: Partial<Env> = {}) =>
  usedTokens(e, { holds: () => true, defined: () => true, fits: () => true, maxRules: MAX_RULES, ...env });
const el = (selector = '.card') => document.querySelector(selector) as Element;

describe('usedTokens, from a page’s rules', () => {
  it('names the token a rule’s declaration is, for the prop and for the shorthand that holds it', () => {
    page(
      ':root { --surface: #fee; --pad: 8px; --r: 4px; --g: 6px }' +
        '.card { background: var(--surface); padding: var(--pad); border-radius: var(--r); gap: var(--g); color: red }',
      '<div class="card"></div>',
    );
    expect(used(el())).toEqual({
      'background-color': '--surface',
      'padding-top': '--pad',
      'padding-right': '--pad',
      'padding-bottom': '--pad',
      'padding-left': '--pad',
      'border-radius': '--r',
      gap: '--g',
    });
  });

  it('reads a longhand, and a fallback after the name', () => {
    page('.card { margin-top: var(--m, 2px); font-size: var(--text) }', '<div class="card"></div>');
    expect(used(el())).toEqual({ 'margin-top': '--m', 'font-size': '--text' });
  });

  it('skips a declaration that is not one var(): a calc, two values, a Tailwind working variable', () => {
    page(
      '.card { padding: calc(var(--spacing) * 4); background-color: var(--a) var(--b); color: var(--tw-text-opacity) }',
      '<div class="card"></div>',
    );
    expect(used(el())).toEqual({});
  });

  it('only counts rules the element matches', () => {
    page('.card { color: var(--ink) } .other { color: var(--no) } #x { color: var(--no) }', '<div class="card"></div>');
    expect(used(el())).toEqual({ color: '--ink' });
  });

  // happy-dom drops `@layer` (the browser flow in e2e/fieldTokens.spec.ts reads a real one) and a shadow root's `styleSheets`.
  it('follows @supports and a @media that matches, and not one that does not', () => {
    page(
      '@supports (display: grid) { .card { background-color: var(--b) } }' +
        '@media (min-width: 99999px) { .card { padding-top: var(--never) } }' +
        '@media all { .card { margin-top: var(--c) } }',
      '<div class="card"></div>',
    );
    expect(used(el())).toEqual({ 'background-color': '--b', 'margin-top': '--c' });
  });

  it('takes the last declared candidate the page confirms, and none when none is confirmed', () => {
    page(
      '.card { color: var(--first) } .card.on { color: var(--second) } div.card { color: var(--third) }',
      '<div class="card on"></div>',
    );
    expect(used(el(), { holds: (_el, _prop, value) => value !== 'var(--third)' })).toEqual({ color: '--second' });
    expect(used(el(), { holds: () => false })).toEqual({});
  });

  it('does not report a token whose property the element does not have', () => {
    page('.card { color: var(--missing) }', '<div class="card"></div>');
    expect(used(el(), { defined: () => false })).toEqual({});
  });

  it('puts the inline style first, and lets a plain inline value hide the rule’s token', () => {
    page(
      '.card { color: var(--a); background-color: var(--b) }',
      '<div class="card" style="color: var(--inline)"></div>',
    );
    expect(used(el())).toEqual({ color: '--inline', 'background-color': '--b' });
    el().setAttribute('style', 'color: red');
    expect(used(el())).toEqual({ 'background-color': '--b' });
  });

  it('takes an inline !important token (a preview) without asking the page, and asks for one that isn’t', () => {
    page('.card { color: red }', '<div class="card"></div>');
    const holds = vi.fn(() => false);
    el().setAttribute('style', 'color: var(--chosen) !important');
    expect(used(el(), { holds })).toEqual({ color: '--chosen' });
    expect(holds).not.toHaveBeenCalled();
    el().setAttribute('style', 'color: var(--chosen)');
    expect(used(el(), { holds })).toEqual({});
    expect(holds).toHaveBeenCalled();
  });

  it('does not take an inline !important shorthand on trust, nor a value the prop could not have', () => {
    page('.card { color: red }', '<div class="card"></div>');
    // The probe cannot confirm what an !important declaration holds; for a shorthand that is the end of it.
    el().setAttribute('style', 'padding: var(--p) !important');
    expect(used(el(), { holds: () => false })).toEqual({});
    // A longhand is the prop's own declaration, but its token must be a value the prop takes.
    el().setAttribute('style', 'color: var(--size) !important');
    expect(used(el(), { holds: () => false, fits: () => false })).toEqual({});
    expect(used(el(), { holds: () => false, fits: () => true })).toEqual({ color: '--size' });
  });

  it('breaks a tie between tokens that agree by the more specific selector, then by order', () => {
    page(
      '#a { background-color: var(--surface) } .y { background-color: var(--card) } .y { color: var(--first) } .y { color: var(--second) }',
      '<div id="a" class="y"></div>',
    );
    expect(used(el('#a'))).toEqual({ 'background-color': '--surface', color: '--second' });
  });

  it('uses the most specific part of a selector list the element matches', () => {
    page('#a, .nope { color: var(--id) } .y.y { color: var(--classes) }', '<div id="a" class="y"></div>');
    expect(used(el('#a'))).toEqual({ color: '--id' });
  });

  it('passes over a sheet it cannot read, and the canvas’s own sheets', () => {
    page('.card { color: var(--a) }', '<div class="card"></div>');
    const own = new CSSStyleSheet();
    own.replaceSync('.card { background-color: var(--own) }');
    markOwnSheet(own);
    const adopted = new CSSStyleSheet();
    adopted.replaceSync('.card { margin-top: var(--adopted) }');
    document.adoptedStyleSheets = [own, adopted];
    const unreadable = Object.defineProperty(new CSSStyleSheet(), 'cssRules', {
      get() {
        throw new DOMException('no', 'SecurityError');
      },
    });
    document.adoptedStyleSheets = [own, adopted, unreadable];
    expect(used(el())).toEqual({ color: '--a', 'margin-top': '--adopted' });
  });

  it('survives a selector the browser throws on', () => {
    page('.card { color: var(--a) } .card:not(:has-slotted(x)) { color: var(--b) }', '<div class="card"></div>');
    expect(() => used(el())).not.toThrow();
  });

  it('reads the open shadow root the element is in, not the document', () => {
    page('.in { color: var(--document) }', '<div id="host"></div>');
    const root = (document.getElementById('host') as Element).attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.in { color: var(--shadow) }');
    root.adoptedStyleSheets = [sheet];
    root.innerHTML = '<p class="in"></p>';
    expect(used(root.querySelector('.in') as Element)).toEqual({ color: '--shadow' });
  });
});

describe('usedTokens, bounded and kept', () => {
  it('looks at no more rules than its budget, and still answers', () => {
    const filler = Array.from({ length: 300 }, (_, i) => `.f${i} { color: red }`).join('\n');
    page(`${filler}\n.card { color: var(--late) }`, '<div class="card"></div>');
    expect(used(el(), { maxRules: 100 })).toEqual({});
    expect(used(el(), { maxRules: 10_000 })).toEqual({ color: '--late' });
  });

  it('does not walk the rules again for the same element while nothing it depends on changed', () => {
    page('.card { color: var(--a) }', '<div class="card"></div>');
    const matched = vi.spyOn(Element.prototype, 'matches');
    try {
      used(el());
      const first = matched.mock.calls.length;
      expect(first).toBeGreaterThan(0);
      used(el());
      expect(matched.mock.calls.length).toBe(first);
      el().className = 'card changed';
      used(el());
      expect(matched.mock.calls.length).toBeGreaterThan(first);
    } finally {
      matched.mockRestore();
    }
  });

  it('walks again after a moment, so a rule changed in place is seen', () => {
    page('.card { color: var(--a) }', '<div class="card"></div>');
    expect(used(el())).toEqual({ color: '--a' });
    const rule = (document.styleSheets[0] as CSSStyleSheet).cssRules[0] as CSSStyleRule;
    rule.style.setProperty('color', 'var(--b)');
    expect(used(el())).toEqual({ color: '--a' });
    const now = performance.now();
    vi.spyOn(performance, 'now').mockReturnValue(now + KEEP_MS + 1);
    try {
      expect(used(el())).toEqual({ color: '--b' });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('walks again when the page adds a rule, or replaces a sheet', () => {
    page('.card { color: var(--a) }', '<div class="card"></div>');
    expect(used(el())).toEqual({ color: '--a' });
    const sheet = document.styleSheets[0] as CSSStyleSheet;
    sheet.insertRule('.card { background-color: var(--b) }', sheet.cssRules.length);
    expect(used(el())).toEqual({ color: '--a', 'background-color': '--b' });
  });
});
