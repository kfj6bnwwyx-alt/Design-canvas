// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isTreeAnswer,
  MAX_TREE_LOOKED,
  MAX_TREE_MATCHES,
  MAX_TREE_NAME,
  MAX_TREE_ROWS,
  type TreeAsk,
} from '../shared/elementTree.ts';
import { readTree } from './elementTree.ts';
import { ElementRegistry } from './registry.ts';

let registry = new ElementRegistry();
const page = (html: string) => {
  registry = new ElementRegistry();
  document.body.innerHTML = html;
};
const $ = (selector: string) => document.querySelector(selector) as Element;
const id = (selector: string) => registry.idOf($(selector));
const read = (ask: Partial<TreeAsk> = {}) => readTree(document, registry, { open: [], ...ask });
/** Each row as its depth in dots and its name. */
const lines = (ask: Partial<TreeAsk> = {}) => read(ask).rows.map((r) => '.'.repeat(r.depth) + r.name);
const items = (n: number, prefix = 'item') =>
  Array.from({ length: n }, (_, i) => `<li id="${prefix}${i + 1}">${prefix} ${i + 1}</li>`).join('');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('readTree', () => {
  it("lists the body's children, closed", () => {
    page('<main><p>Hi</p></main><script></script>');
    expect(read()).toEqual({
      rows: [{ id: id('main'), depth: 0, kind: 'box', name: 'main', open: false }],
      omitted: 0,
    });
  });

  it('opens what it is asked to, in order, each a level deeper', () => {
    page('<main><section><p>One</p></section><p>Two</p></main><footer>End</footer>');
    expect(lines({ open: [id('main'), id('section'), 'unknown-1'] })).toEqual([
      'main',
      '.section',
      '..One',
      '.Two',
      'End',
    ]);
    const rows = read({ open: [id('main')] }).rows;
    expect(rows.map((r) => r.open)).toEqual([true, false, null, null]);
  });

  it('names by label, then own text, then tag and class', () => {
    page(
      '<img alt="Logo"><p>Hello <b>you</b></p><div class="card big"><p>x</p><p>y</p></div>' +
        '<nav aria-label="  Main   menu ">Home</nav>',
    );
    expect(read().rows.map((r) => [r.name, r.tag, r.kind])).toEqual([
      ['Logo', 'img', 'image'],
      ['Hello', 'p', 'text'],
      ['div.card', undefined, 'box'],
      ['Main menu', 'nav', 'text'],
    ]);
  });

  it('cuts a long name to the limit', () => {
    page(`<p>${'word '.repeat(40)}</p>`);
    expect(read().rows[0].name).toHaveLength(MAX_TREE_NAME);
    expect(isTreeAnswer(read())).toBe(true);
  });

  it('tells controls, drawings and frames apart', () => {
    page('<button>Go</button><a href="/x">Link</a><input><svg></svg><canvas></canvas><iframe srcdoc="x"></iframe>');
    expect(read().rows.map((r) => r.kind)).toEqual(['control', 'control', 'control', 'drawing', 'drawing', 'frame']);
  });

  it('judges an element with no box of its own by its parent and its own visibility', () => {
    // As Chrome has it: nothing with `display: contents` has a box to check.
    const real = Element.prototype.checkVisibility;
    const spy = vi.spyOn(Element.prototype, 'checkVisibility').mockImplementation(function (this: Element, options) {
      return getComputedStyle(this).display !== 'contents' && real.call(this, options);
    });
    const contents = 'style="display: contents"';
    page(
      `<p ${contents}>shown</p>` +
        `<p style="display: contents; visibility: hidden">invisible</p>` +
        `<div style="display: none"><p ${contents}>in none</p><b>x</b></div>` +
        `<div ${contents}><div ${contents}><i>a</i><p ${contents}>two deep</p></div></div>`,
    );
    const rows = read({ query: 'p' }).rows;
    spy.mockRestore();
    expect(rows.map((r) => [r.name, r.hidden])).toEqual([
      ['shown', undefined],
      ['invisible', true],
      ['in none', true],
      ['two deep', undefined],
    ]);
  });

  it('takes a tag that names a property of every object as any other', () => {
    page('<constructor>a</constructor><tostring></tostring>');
    expect(read().rows.map((r) => r.kind)).toEqual(['text', 'box']);
    expect(isTreeAnswer(read())).toBe(true);
  });

  it('marks what is not shown', () => {
    page('<p style="display: none">a</p><p style="visibility: hidden">b</p><p>c</p>');
    expect(read().rows.map((r) => r.hidden)).toEqual([true, true, undefined]);
  });
});

describe('readTree folding', () => {
  it('folds a plain wrapper into its child, and keeps one with padding', () => {
    page('<div><span><p>Deep</p></span></div><div style="padding: 4px"><p>Padded</p></div>');
    expect(lines()).toEqual(['Deep', 'div']);
  });

  it('keeps a wrapper that has a look or a name of its own', () => {
    const kept = [
      'id="a"',
      'role="list"',
      'aria-label="Box"',
      'style="background-color: red"',
      'style="background-image: url(a.png)"',
      'style="border: 1px solid black"',
      'style="box-shadow: 0 0 4px black"',
    ];
    for (const attribute of kept) {
      page(`<div ${attribute}><p>In</p></div>`);
      expect(read().rows[0].open, attribute).toBe(false);
    }
    for (const html of ['<div>Text <p>In</p></div>', '<div><p>a</p><p>b</p></div>', '<section><p>In</p></section>']) {
      page(html);
      expect(read().rows[0].open, html).toBe(false);
    }
  });

  it('shows a folded wrapper when it is the one to reveal', () => {
    page('<div class="wrap"><p>In</p></div>');
    expect(lines()).toEqual(['In']);
    expect(lines({ reveal: id('.wrap') })).toEqual(['div.wrap']);
  });

  it('keeps a selected wrapper unfolded in later readings, and opens nothing for it', () => {
    page('<main><div class="wrap"><p>In</p></div></main>');
    const keep = id('.wrap');
    expect(lines({ keep })).toEqual(['main']);
    expect(lines({ keep, open: [id('main')] })).toEqual(['main', '.div.wrap']);
  });
});

describe('readTree reveal and keep', () => {
  it('opens the way to the element to reveal, through a shadow root', () => {
    page('<main><section id="host"><p>Light</p></section></main>');
    const root = $('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<ul><li>Shade</li><li>Other</li></ul>';
    const reveal = registry.idOf(root.querySelector('li') as Element);
    expect(lines({ reveal })).toEqual(['main', '.section', '..ul', '...Shade', '...Other', '..Light']);
  });

  it('keeps the element to reveal when it is past the 200th child', () => {
    page(`<ul>${items(250)}</ul>`);
    const { rows, omitted } = read({ reveal: id('#item240') });
    expect(rows).toHaveLength(202);
    expect(rows[201].name).toBe('item 240');
    expect(rows[0].more).toBe(49);
    expect(omitted).toBe(0);
  });

  it('keeps a selected element past the 200th child only where its parents are open', () => {
    page(`<ul>${items(250)}</ul>`);
    const keep = id('#item240');
    expect(read({ keep }).rows).toHaveLength(1);
    const { rows } = read({ keep, open: [id('ul')] });
    expect(rows.at(-1)?.name).toBe('item 240');
    expect(rows[0].more).toBe(49);
  });

  it('ignores an element to reveal that has left the page', () => {
    page('<main><p>a</p></main>');
    const reveal = id('p');
    $('p').remove();
    expect(lines({ reveal })).toEqual(['main']);
  });
});

describe('readTree limits', () => {
  const lists = () => Array.from({ length: 6 }, (_, i) => `<ul id="u${i}">${items(200, `u${i}-`)}</ul>`).join('');
  const openAll = () => Array.from({ length: 6 }, (_, i) => id(`#u${i}`));

  it('stops at 1,000 rows and says how many it left out', () => {
    page(lists());
    const answer = read({ open: openAll() });
    expect(answer.rows).toHaveLength(MAX_TREE_ROWS);
    // The last list's row is past the limit, so its own 200 are never walked: `omitted` is at least this many.
    expect(answer.omitted).toBe(6);
    expect(isTreeAnswer(answer)).toBe(true);
  });

  it('holds room for the way to what it reveals and keeps', () => {
    page(lists());
    const reveal = registry.idOf(document.getElementById('u5-200') as Element);
    const keep = registry.idOf(document.getElementById('u5-199') as Element);
    const { rows, omitted } = read({ open: openAll(), reveal, keep });
    expect(rows).toHaveLength(MAX_TREE_ROWS);
    expect(rows.slice(-3).map((r) => r.name)).toEqual(['ul', 'u5- 199', 'u5- 200']);
    expect(omitted).toBe(206);
  });

  it("says how many of the body's children it left out", () => {
    page('<p>x</p>'.repeat(205));
    const { rows, omitted } = read();
    expect([rows.length, omitted]).toEqual([200, 5]);
  });

  it('opens no more than the limit of ids', () => {
    page('<main><p>a</p></main>');
    const open = [...Array.from({ length: 500 }, (_, i) => `x-${i}`), id('main')];
    expect(lines({ open })).toEqual(['main']);
  });
});

describe('readTree leaves out', () => {
  it('lists nothing inside an svg or a frame', () => {
    page('<svg><g><path></path></g></svg><iframe srcdoc="x"><p>fallback</p></iframe>');
    const answer = read({ open: [id('svg'), id('iframe')] });
    expect(answer.rows.map((r) => [r.name, r.open])).toEqual([
      ['svg', null],
      ['iframe', null],
    ]);
  });

  it("leaves out the canvas's own elements", () => {
    page('<canvas-inspector-overlay></canvas-inspector-overlay><style></style><main><template></template></main>');
    expect(read().rows.map((r) => [r.name, r.open])).toEqual([['main', null]]);
  });
});

describe('readTree filter', () => {
  it("finds a match that isn't open, at depth 0", () => {
    page('<main><section><p class="lead">Deep Treasure</p></section></main>');
    expect(read({ query: 'treasure' })).toEqual({
      rows: [{ id: id('p'), depth: 0, kind: 'text', name: 'Deep Treasure', tag: 'p.lead', open: null }],
      omitted: 0,
    });
    expect(lines({ query: 'P.LEAD' })).toEqual(['Deep Treasure']);
    expect(lines({ query: 'nothing' })).toEqual([]);
  });

  it('matches past where a name is cut, and in shadow roots', () => {
    page(`<p>${'word '.repeat(40)}needle</p><div id="host"></div>`);
    $('#host').attachShadow({ mode: 'open' }).innerHTML = '<b>needle too</b>';
    expect(read({ query: 'needle' }).rows).toHaveLength(2);
  });

  it('stops at the limit of matches and counts the rest', () => {
    page(`<ul>${items(MAX_TREE_MATCHES + 7)}</ul>`);
    const { rows, omitted } = read({ query: 'item' });
    expect([rows.length, omitted]).toEqual([MAX_TREE_MATCHES, 7]);
  });

  it('looks at no more than 5,000 elements, and says it stopped', () => {
    page(`${'<i></i>'.repeat(MAX_TREE_LOOKED)}<p>needle</p>`);
    expect(read({ query: 'needle' })).toEqual({ rows: [], omitted: 0, stopped: true });
  });

  it("didn't stop when the page has exactly as many as it looks at", () => {
    page('<i></i>'.repeat(MAX_TREE_LOOKED));
    expect(read({ query: 'needle' })).toEqual({ rows: [], omitted: 0 });
  });

  it('never says it stopped with no filter', () => {
    page('<i></i>'.repeat(MAX_TREE_LOOKED + 1));
    expect(read().stopped).toBeUndefined();
  });

  it('is no filter when only spaces are asked for', () => {
    page('<main><p>a</p></main>');
    expect(lines({ query: '  ' })).toEqual(['main']);
  });
});

// A form's fields take the place of its own properties by their names, and an image's takes the document's.
describe('readTree past shadowed properties', () => {
  const shadow = (on: object, name: string, value: unknown) =>
    Object.defineProperty(on, name, { configurable: true, value });
  const FORM = '<main><form class="f" aria-label="Sign up"><label>Email</label><input></form></main>';
  const everything = () => [read({ open: [id('main'), id('form')] }), read({ query: 'label' })];

  for (const name of [
    'children',
    'childNodes',
    'shadowRoot',
    'localName',
    'nodeType',
    'parentElement',
    'parentNode',
    'id',
    'getAttribute',
    'hasAttribute',
    'checkVisibility',
  ]) {
    it(`reads a form with a field named ${name}`, () => {
      page(FORM);
      const before = everything();
      const decoy = document.createElement('div');
      decoy.innerHTML = '<b>decoy</b>';
      shadow($('form'), name, decoy);
      expect(everything()).toEqual(before);
      // happy-dom takes the page down through the public properties.
      Reflect.deleteProperty($('form'), name);
    });
  }

  it('reveals a field of a form with a field named parentElement, and ends', () => {
    page(FORM);
    const reveal = id('input');
    const form = $('form');
    // happy-dom's own check walks up by `parentElement`, which Chrome's doesn't.
    const spy = vi.spyOn(Element.prototype, 'checkVisibility').mockReturnValue(true);
    shadow(form, 'parentElement', $('input'));
    shadow(form, 'parentNode', $('input'));
    expect(lines({ reveal })).toEqual(['main', '.Sign up', '..Email', '..input']);
    spy.mockRestore();
  });

  it('reads the body of a document whose `body` is an image of that name', () => {
    page('<main></main><img name="body">');
    shadow(document, 'body', $('img'));
    const rows = read().rows;
    Reflect.deleteProperty(document, 'body');
    expect(rows.map((r) => r.name)).toEqual(['main', 'img']);
  });
});
