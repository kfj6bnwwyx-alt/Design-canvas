// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { STYLE_PROPS } from '../shared/protocol.ts';
import { leaveOut } from './pagePrivate.ts';
import { label, parentOf, resolveSelector, snapshot } from './snapshot.ts';

const page = (html: string) => {
  document.body.innerHTML = html;
};
const $ = (selector: string) => document.querySelector(selector) as Element;

afterEach(() => {
  document.body.innerHTML = '';
});

it('says what the project left out when the element was described, and nothing where it named nothing', () => {
  page('<p>x</p>');
  expect(snapshot($('p'), 'e1', [])).not.toHaveProperty('leftOut');
  leaveOut(['.who', '#b']);
  expect(snapshot($('p'), 'e1', []).leftOut).toEqual(['.who', '#b']);
  leaveOut([]);
});

describe('snapshot selectors', () => {
  it('uses an id when the element has a plain one, and stops there', () => {
    page('<main><div id="hero"><p class="lead">Hi</p></div></main>');
    expect(snapshot($('p'), 'e1', []).selector).toBe('#hero > p.lead');
  });

  it('ignores ids that are not safe in a selector, using tag and classes instead', () => {
    page('<div id="1a:b" class="box"><span>x</span></div>');
    expect(snapshot($('span'), 'e1', []).selector).toBe('body > div.box > span');
  });

  it('adds :nth-of-type only where same-tag siblings make it ambiguous', () => {
    page('<ul><li>a</li><li>b</li><li>c</li></ul><p>x</p>');
    expect(snapshot(document.querySelectorAll('li')[1], 'e1', []).selector).toBe('body > ul > li:nth-of-type(2)');
    expect(snapshot($('p'), 'e2', []).selector).toBe('body > p');
  });

  it('keeps at most three plain class names and drops ones a selector cannot hold', () => {
    page('<div class="a b c d 1x w-1/2"></div>');
    expect(snapshot($('div'), 'e1', []).selector).toBe('body > div.a.b.c');
    page('<div class="1x w-1/2 ok"></div>');
    expect(snapshot($('div'), 'e1', []).selector).toBe('body > div.ok');
  });

  it('leaves out the classes a framework puts on and takes off as the page runs, so the selector holds after a click', () => {
    // Angular marks a form and its controls as the person types; Vue marks the active link and a transition's steps.
    page(
      '<form class="form ng-untouched ng-pristine ng-valid"><input class="field ng-invalid ng-dirty ng-touched"><a class="nav router-link-active router-link-exact-active">a</a><p class="note fade-enter-active v-leave-to">n</p></form>',
    );
    expect(snapshot($('input'), 'e1', []).selector).toBe('body > form.form > input.field');
    expect(snapshot($('a'), 'e2', []).selector).toBe('body > form.form > a.nav');
    expect(snapshot($('p'), 'e3', []).selector).toBe('body > form.form > p.note');
    expect(label($('form'))).toBe('form.form');
  });

  it('counts the same kind of element by its own classes, not by the state it happens to be in', () => {
    page('<input class="f ng-pristine"><input class="f ng-dirty"><input class="g">');
    expect(snapshot($('input'), 'e1', []).similar).toBe(2);
  });

  it('keeps the page’s own classes, state ones too, in the payload', () => {
    page('<input class="f ng-pristine">');
    expect(snapshot($('input'), 'e1', []).classes).toBe('f ng-pristine');
  });

  it('goes at most four levels up', () => {
    page('<section><div><div><div><i></i></div></div></div></section>');
    expect(snapshot($('i'), 'e1', []).selector.split(' > ')).toHaveLength(4);
  });

  it('joins shadow roots with >>> and resolves them back to the same element', () => {
    page('<div id="host"></div>');
    const root = $('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<p class="in">Hi</p>';
    const inner = root.querySelector('p') as Element;
    const { selector } = snapshot(inner, 'e1', []);
    expect(selector).toBe('#host >>> p.in');
    expect(resolveSelector(selector)).toBe(inner);
  });
});

describe('resolveSelector', () => {
  it('is null for no match, an invalid selector, or a missing shadow host', () => {
    page('<p class="a">x</p>');
    expect(resolveSelector('p.a')).toBe($('p'));
    expect(resolveSelector('p.b')).toBeNull();
    expect(resolveSelector('p..')).toBeNull();
    expect(resolveSelector('#nope >>> p')).toBeNull();
  });
});

describe('label and parentOf', () => {
  it('labels with tag, id and the first two classes', () => {
    page('<div id="x" class="  a   b c "></div><svg class="s"></svg>');
    expect(label($('div'))).toBe('div#x.a.b');
    expect(label($('svg'))).toBe('svg.s');
  });

  it('steps out of a shadow root to its host', () => {
    page('<div id="host"></div>');
    const root = $('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<p></p>';
    expect(parentOf(root.querySelector('p') as Element)).toBe($('#host'));
    expect(parentOf(document.documentElement)).toBeNull();
  });
});

describe('snapshot', () => {
  it('records text clipped, html trimmed, ancestors outermost first, and every style prop', () => {
    page(`<div class="card"><p class="t">${'w '.repeat(100)}<b><i><u><s>deep</s></u></i></b></p></div>`);
    const s = snapshot($('p'), 'e9', ['gap']);
    expect(s.id).toBe('e9');
    expect(s.tag).toBe('p');
    expect(s.text.length).toBe(120);
    expect(s.text.endsWith('…')).toBe(true);
    expect(s.ancestors).toEqual(['body', 'div.card']);
    expect(s.overridden).toEqual(['gap']);
    expect(Object.keys(s.styles).sort()).toEqual([...STYLE_PROPS].sort());
    expect(s.html.length).toBeLessThanOrEqual(600);
    expect(s.html).not.toContain('deep');
  });

  it('counts same-tag same-class elements in the same root, never fewer than one', () => {
    page('<i class="a"></i><i class="a"></i><i class="a b"></i>');
    expect(snapshot($('i'), 'e1', []).similar).toBe(2);
    expect(snapshot(document.querySelectorAll('i')[2], 'e2', []).similar).toBe(1);
  });
});

describe('selectors through shadow roots', () => {
  /** A host under `parent` with an open shadow root holding `html`; the root is returned. */
  function shadowUnder(parent: Element | ShadowRoot, tag: string, html: string): ShadowRoot {
    const host = document.createElement(tag);
    parent.appendChild(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = html;
    return root;
  }

  it('carries the host however deep the element is inside its root', () => {
    const root = shadowUnder(
      document.body,
      'x-card',
      '<div><section><article><ul><li><b>deep</b></li></ul></article></section></div>',
    );
    const deep = root.querySelector('b') as Element;
    const selector = snapshot(deep, 'e1', []).selector;
    expect(selector).toBe('body > x-card >>> article > ul > li > b');
    expect(resolveSelector(selector)).toBe(deep);
  });

  it('carries every host of nested components, each deep in the one above', () => {
    const outer = shadowUnder(document.body, 'x-app', '<div><div><div><div><div></div></div></div></div></div>');
    const middle = shadowUnder(
      outer.querySelector('div div div div div') as Element,
      'x-list',
      '<p><i><u><s><em></em></s></u></i></p>',
    );
    const inner = shadowUnder(
      middle.querySelector('em') as Element,
      'x-row',
      '<div><div><div><div><span>row</span></div></div></div></div>',
    );
    const target = inner.querySelector('span') as Element;
    const selector = snapshot(target, 'e1', []).selector;
    expect(selector.split(' >>> ')).toHaveLength(4);
    expect(resolveSelector(selector)).toBe(target);
  });

  it('tells siblings directly under a shadow root apart', () => {
    const root = shadowUnder(document.body, 'x-two', '<p>first</p><p>second</p>');
    const second = root.querySelectorAll('p')[1];
    const selector = snapshot(second, 'e1', []).selector;
    expect(selector).toBe('body > x-two >>> p:nth-of-type(2)');
    expect(resolveSelector(selector)).toBe(second);
  });

  it('shortens the ancestors, never the hosts, to stay within the limit', () => {
    const long = (n: number) => `c${n}-${'x'.repeat(100)}`;
    const wrap = (inner: string) => `<div class="${long(1)} ${long(2)} ${long(3)}">${inner}</div>`;
    const deep = wrap(wrap(wrap('<b></b>')));
    let root = shadowUnder(document.body, 'x-one', deep);
    for (let n = 0; n < 2; n++) root = shadowUnder(root.querySelector('b') as Element, 'x-more', deep);
    const target = root.querySelector('b') as Element;
    const selector = snapshot(target, 'e1', []).selector;
    expect(selector.length).toBeLessThanOrEqual(1000);
    expect(selector).toMatch(/x-one >>> .*x-more >>> .*x-more >>> .*b$/);
    expect(resolveSelector(selector)).toBe(target);
  });
});

describe('where the page says an element is written', () => {
  const at = (place: string) => `data-canvas-source="${place}"`;

  it('is its own place, or that of the nearest element around it that says', () => {
    page(`<main ${at('src/App.tsx:1:1')}><p ${at('src/P.tsx:2:3')}>x<b><i>y</i></b></p></main>`);
    expect(snapshot($('p'), 'e1', [])).toMatchObject({ source: 'src/P.tsx:2:3' });
    expect(snapshot($('p'), 'e1', [])).not.toHaveProperty('sourceWithin');
    expect(snapshot($('i'), 'e1', [])).toMatchObject({ sourceWithin: 'src/P.tsx:2:3' });
    expect(snapshot($('i'), 'e1', [])).not.toHaveProperty('source');
  });

  it('says how many elements the same place puts on the page', () => {
    page(`<p ${at('src/P.tsx:2:3')}>x</p><p ${at('src/P.tsx:2:3')}>y</p><p ${at('src/Q.tsx:2:3')}>z</p>`);
    expect(snapshot($('p'), 'e1', [])).toMatchObject({ similar: 3, fromSource: 2 });
  });

  it('is nothing on a page that says nothing, and passes over what is no place', () => {
    page('<main><p>x</p></main>');
    expect(snapshot($('p'), 'e1', [])).not.toHaveProperty('sourceWithin');
    page(`<main ${at('src/App.tsx:1:1')}><p ${at('../../etc/passwd:1:1')}>x</p></main>`);
    expect(snapshot($('p'), 'e1', [])).toMatchObject({ sourceWithin: 'src/App.tsx:1:1' });
    expect(snapshot($('p'), 'e1', [])).not.toHaveProperty('source');
  });

  it('is not in the markup the element is told by', () => {
    page(`<p ${at('src/P.tsx:2:3')} class="a">x<b ${at('src/P.tsx:2:9')}>y</b></p>`);
    expect(snapshot($('p'), 'e1', []).html).toBe('<p class="a">x<b>y</b></p>');
    expect($('p').hasAttribute('data-canvas-source')).toBe(true);
  });
});
