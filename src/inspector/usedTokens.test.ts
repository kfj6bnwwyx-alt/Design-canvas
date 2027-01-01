// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markOwnSheet } from './embedShield.ts';
import { KEEP_MS } from './sheetKey.ts';
import { clearUsedTokenCache, cornerTokensOf, type Env, MAX_RULES, usedTokens } from './usedTokens.ts';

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

  it('names the token for the side a multi-value shorthand puts it in, and for a gap or radius that repeats one', () => {
    page(
      '.card { padding: var(--a) var(--b); margin: 4px var(--m) 8px; gap: var(--g) var(--g); border-radius: var(--r) var(--r) }' +
        '.card { background: var(--surface) url(x.png) no-repeat }',
      '<div class="card"></div>',
    );
    expect(used(el())).toEqual({
      'padding-top': '--a',
      'padding-right': '--b',
      'padding-bottom': '--a',
      'padding-left': '--b',
      'margin-right': '--m',
      'margin-left': '--m',
      gap: '--g',
      'border-radius': '--r',
      'background-color': '--surface',
    });
  });

  it('asks the page about each part, so a part that is not what the side computes to is not named', () => {
    page('.card { padding: var(--a) var(--b) }', '<div class="card"></div>');
    const holds = (_el: Element, prop: string, value: string) => value === 'var(--a)' && prop.endsWith('top');
    expect(used(el(), { holds })).toEqual({ 'padding-top': '--a' });
  });

  it('names nothing for a gap of two different tokens, or a box part that is a calculation', () => {
    page('.card { gap: var(--a) var(--b); padding: calc(var(--a) * 2) var(--b) }', '<div class="card"></div>');
    expect(used(el())).toEqual({ 'padding-right': '--b', 'padding-left': '--b' });
  });

  it('reads the part of an inline multi-value shorthand, and a plain one hides the rule’s token', () => {
    page('.card { padding-top: var(--rule) }', '<div class="card" style="padding: var(--a) var(--b)"></div>');
    expect(used(el())['padding-right']).toBe('--b');
    expect(used(el())['padding-top']).toBe('--a');
    el().setAttribute('style', 'padding: 4px 8px');
    expect(used(el())['padding-top']).toBeUndefined();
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

  it('tries an `!important` declaration first, as the cascade takes it over a heavier normal one', () => {
    page(
      '.card { color: var(--wins) !important } div.card.on { color: var(--heavier) }',
      '<div class="card on"></div>',
    );
    expect(used(el())).toEqual({ color: '--wins' });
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

  it('reads the :host rules of the shadow root an element hosts, below the rules of the page around it', () => {
    page('#host { background-color: var(--outer) }', '<div id="host" class="on"></div>');
    const host = document.getElementById('host') as Element;
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      ':host { color: var(--plain); background-color: var(--inner) } :host(.on) { margin-top: var(--on) } :host(.off) { margin-top: var(--off) } :host .x { padding-top: var(--no) }',
    );
    root.adoptedStyleSheets = [sheet];
    // The page around the host outranks the host's own rule for the same prop.
    expect(used(host)).toEqual({ color: '--plain', 'background-color': '--outer', 'margin-top': '--on' });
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

describe('usedTokens, through shadow roots', () => {
  interface Given {
    selectorText: string;
    style: CSSStyleDeclaration;
    cssRules: Given[];
  }
  /** A style rule as a browser gives it: happy-dom reads neither nesting nor `::slotted`, so they are stated. */
  function rule(selectorText: string, decls = '', cssRules: Given[] = []): Given {
    const { style } = document.createElement('p');
    style.cssText = decls;
    return { selectorText, style, cssRules };
  }

  /** A host in the page with an open root holding `inner` and these rules; its light children are `light`. */
  function host(rules: Given[], inner = '', light = ''): ShadowRoot {
    document.body.innerHTML = `<x-host class="on">${light}</x-host>`;
    const root = el('x-host').attachShadow({ mode: 'open' });
    root.innerHTML = inner;
    Object.defineProperty(root, 'adoptedStyleSheets', { value: [{ disabled: false, cssRules: rules }] });
    return root;
  }

  /** Say which slot shows an element, as a browser does. */
  const slotInto = (element: Element, slot: Element) => Object.defineProperty(element, 'assignedSlot', { value: slot });

  it('reads a host rule with its condition in the brackets, and one nested in a :host rule', () => {
    host([
      rule(':host(.on:first-child)', 'padding-left: var(--a)'),
      rule(':host', '', [rule('&', 'padding-top: var(--b)')]),
      // Chrome applies neither of these.
      rule(':host(.on):first-child', 'margin-top: var(--no)'),
      rule(':host', '', [rule('&:first-child', 'margin-left: var(--no)')]),
    ]);
    expect(used(el('x-host'))).toEqual({ 'padding-left': '--a', 'padding-top': '--b' });
  });

  it('leaves out a host rule whose condition does not hold, and one about something else', () => {
    host([
      rule(':host(.off:first-child)', 'padding-left: var(--a)'),
      rule(':host .x', 'padding-top: var(--b)'),
      rule(':host.on', 'margin-top: var(--c)'),
    ]);
    expect(used(el('x-host'))).toEqual({});
  });

  it('reads rules for elements inside the root that start at the host, flat or nested', () => {
    const root = host(
      [
        rule(':host(.on) .t', 'padding-left: var(--a)'),
        rule(':host > p', 'padding-top: var(--b)'),
        rule(':host(.off) .t', 'margin-top: var(--no)'),
        rule(':host', '', [rule('.t', 'margin-left: var(--c)')]),
      ],
      '<p class="t">t</p>',
    );
    expect(used(root.querySelector('.t') as Element)).toEqual({
      'padding-left': '--a',
      'padding-top': '--b',
      'margin-left': '--c',
    });
  });

  it('reads ::slotted rules for the element that was slotted, under the page’s own rules', () => {
    const root = host(
      [
        rule('::slotted(.lit)', 'padding-left: var(--a); margin-top: var(--b)'),
        rule('slot.named::slotted(*)', 'padding-top: var(--no)'),
        rule(':host', '', [rule('::slotted(p)', 'margin-left: var(--c)')]),
      ],
      '<slot></slot>',
    );
    document.head.insertAdjacentHTML('beforeend', '<style>.lit { margin-top: var(--page) }</style>');
    el('x-host').innerHTML = '<p class="lit">x</p>';
    slotInto(el('.lit'), root.querySelector('slot') as Element);
    expect(used(el('.lit'))).toEqual({ 'padding-left': '--a', 'margin-left': '--c', 'margin-top': '--page' });
  });
});

describe('cornerTokensOf', () => {
  const corners = (e: Element, env: Partial<Env> = {}) =>
    cornerTokensOf(e, { holds: () => true, defined: () => true, fits: () => true, maxRules: MAX_RULES, ...env });

  it('names each corner’s token from its own part of the radius', () => {
    page('.card { border-radius: var(--a) 0 var(--b) 0 }', '<div class="card"></div>');
    expect(corners(el())).toEqual({ 'border-top-left-radius': '--a', 'border-bottom-right-radius': '--b' });
  });

  it('reads a logical corner', () => {
    page('.card { border-start-start-radius: var(--a) }', '<div class="card"></div>');
    expect(corners(el())).toEqual({ 'border-top-left-radius': '--a' });
  });

  it('takes a preview’s inline radius without asking the page', () => {
    page('.card { color: red }', '<div class="card"></div>');
    el().setAttribute('style', 'border-radius: var(--b) 0 0 0 !important');
    expect(corners(el(), { holds: () => false })).toEqual({ 'border-top-left-radius': '--b' });
  });

  it('names none where one token is the whole radius', () => {
    page('.card { border-radius: var(--a) }', '<div class="card"></div>');
    expect(corners(el())).toEqual({});
  });
});
