// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_PARTS } from '../shared/partTokens.ts';
import { partsAround, readParts } from './partTokens.ts';

function page(css: string, html: string): void {
  document.head.innerHTML = '';
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  document.body.innerHTML = html;
}

const read = () => readParts(document, () => null);
const listed = () => read().list.map((t) => `${t.selector} ${t.name} ${t.value ?? t.declared}`);

beforeEach(() => {
  document.adoptedStyleSheets = [];
  document.documentElement.className = '';
  document.body.className = '';
});

afterEach(() => vi.restoreAllMocks());

/** happy-dom doesn't inherit a custom property when asked for it by name; a browser does. */
function inheritTokens(): void {
  const view = document.defaultView as Window & typeof globalThis;
  const real = view.getComputedStyle.bind(view);
  const comesTo = (el: Element | null, name: string): string =>
    el ? real(el).getPropertyValue(name) || comesTo(el.parentElement, name) : '';
  vi.spyOn(view, 'getComputedStyle').mockImplementation(
    (el) => ({ getPropertyValue: (name: string) => comesTo(el, name) }) as CSSStyleDeclaration,
  );
}

describe('readParts', () => {
  it('lists a token an element inside the body declares, with its selector and text', () => {
    page('#app { --tone: #123456 } .card { --pad: 4px; color: red }', '<div id="app"><p class="card"></p></div>');
    expect(read()).toEqual({
      list: [
        { selector: '#app', name: '--tone', declared: '#123456' },
        { selector: '.card', name: '--pad', declared: '4px' },
      ],
      more: false,
    });
  });

  it('leaves out what the page’s own rows tell of: the root, a theme on it, and the body', () => {
    document.documentElement.className = 'dark';
    document.body.className = 'night';
    page(
      ':root { --a: 1 } .dark { --a: 2 } body { --a: 3 } .night { --a: 4 } body.day { --a: 5 } * { --a: 6 }',
      '<p></p>',
    );
    expect(listed()).toEqual([]);
  });

  it('leaves out a rule no element matches, a passing state, Tailwind’s own names and what isn’t safe to show', () => {
    page('.gone { --a: 1px } p:hover { --b: 1px } p { --tw-ring: 1px; --c: url(x.png); --d: 2px }', '<p></p>');
    expect(listed()).toEqual(['p --d 2px']);
  });

  it('lists only the declaration in force where two rules set the token on the same elements', () => {
    page('.card { --pad: 4px } #one { --pad: 8px } .card { --pad: 6px }', '<p class="card" id="one"></p>');
    expect(listed()).toEqual(['#one --pad 8px']);
  });

  it('lists both where each is in force on an element of its own', () => {
    page('.card { --pad: 4px } #one { --pad: 8px }', '<p class="card" id="one"></p><p class="card"></p>');
    expect(listed()).toEqual(['.card --pad 4px', '#one --pad 8px']);
  });

  it('leaves out a declaration something it can’t weigh has overruled', () => {
    page('.card { --pad: 4px }', '<p class="card" style="--pad: 9px"></p>');
    expect(listed()).toEqual([]);
  });

  it('says what a reference comes to there, and only its text where the elements differ', () => {
    inheritTokens();
    page(
      '#a { --base: 1px } #b { --base: 2px } .card { --pad: var(--base) } .one { --gap: var(--base) }',
      '<div id="a"><p class="card one"></p></div><div id="b"><p class="card"></p></div>',
    );
    const of = (name: string) => read().list.find((t) => t.name === name);
    expect(of('--gap')).toEqual({ selector: '.one', name: '--gap', declared: 'var(--base)', value: '1px' });
    expect(of('--pad')).toEqual({ selector: '.card', name: '--pad', declared: 'var(--base)' });
  });

  it('stops at its limit and says there is more', () => {
    const names = Array.from({ length: MAX_PARTS + 3 }, (_, i) => `--n${i}: ${i}px`).join(';');
    page(`p { ${names} }`, '<p></p>');
    const report = read();
    expect(report.list).toHaveLength(MAX_PARTS);
    expect(report.more).toBe(true);
  });

  it('asks the page about so many selectors and no more, and says there is more', () => {
    page(Array.from({ length: 230 }, (_, i) => `.c${i} { --x${i}: 1px }`).join(' '), '<p class="c229"></p>');
    expect(read()).toEqual({ list: [], more: true });
  });
});

describe('partsAround', () => {
  const around = (selector: string) =>
    partsAround(document.querySelector(selector) as Element, () => null).map(
      (t) => `${t.selector} ${t.name} ${t.value}`,
    );

  beforeEach(inheritTokens);

  it('gives the tokens of the parts an element is in, or is, and none to an element outside them', () => {
    page(
      ':root { --base: 1px } #app { --tone: #123456 } .card { --pad: 4px }',
      '<main id="app"><i class="card"><b></b></i><u></u></main><p></p>',
    );
    expect(around('b')).toEqual(['#app --tone #123456', '.card --pad 4px']);
    expect(around('.card')).toEqual(['#app --tone #123456', '.card --pad 4px']);
    expect(around('u')).toEqual(['#app --tone #123456']);
    expect(around('p')).toEqual([]);
  });

  it('gives the nearest declaration of a name, as it is inherited, over the page’s own', () => {
    page(
      ':root { --pad: 1px } .outer { --pad: 2px } .inner { --pad: 3px }',
      '<div class="outer"><i></i><div class="inner"><b></b></div></div>',
    );
    expect(around('b')).toEqual(['.inner --pad 3px']);
    expect(around('i')).toEqual(['.outer --pad 2px']);
  });

  it('says what a reference comes to on the element', () => {
    page(':root { --brand: #abcdef } .card { --ink: var(--brand) }', '<i class="card"><b></b></i>');
    expect(around('b')).toEqual(['.card --ink #abcdef']);
  });

  it('gives none the element has another value of, by an inline style between', () => {
    page('.card { --pad: 4px }', '<i class="card"><u style="--pad: 9px"><b></b></u></i>');
    expect(around('u')).toEqual([]);
    expect(around('b')).toEqual([]);
  });

  it('gives an element of a shadow root what its host is in', () => {
    page('.card { --pad: 4px }', '<i class="card"><u></u></i>');
    const root = (document.querySelector('u') as Element).attachShadow({ mode: 'open' });
    root.innerHTML = '<b></b>';
    vi.restoreAllMocks();
    const view = document.defaultView as Window & typeof globalThis;
    vi.spyOn(view, 'getComputedStyle').mockReturnValue({ getPropertyValue: () => '4px' } as never);
    expect(partsAround(root.querySelector('b') as Element, () => null)).toMatchObject([{ name: '--pad' }]);
  });

  it('gives none to what is marked private, where a value can say what the page does', () => {
    page('.card { --full-name: Jane }', '<i class="card" data-private><b></b></i>');
    expect(around('.card')).toEqual([]);
    expect(around('b')).toEqual([]);
  });

  it('keeps to its limit', () => {
    const css = Array.from({ length: MAX_PARTS + 5 }, (_, i) => `--t${i}: ${i}px`).join(';');
    page(`.card { ${css} }`, '<i class="card"></i>');
    expect(around('.card')).toHaveLength(MAX_PARTS);
  });
});
