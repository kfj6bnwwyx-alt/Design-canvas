// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { certainElement, normalizeText, resolveAnchor, textOf } from './anchors.ts';

const page = (html: string) => {
  document.body.innerHTML = html;
};
const $ = (selector: string) => document.querySelector(selector) as Element;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('textOf', () => {
  it('collapses whitespace and clips at 120 characters', () => {
    page('<p id="p">  a \n  b </p><p id="q"></p>');
    expect(textOf($('#p'))).toBe('a b');
    expect(textOf($('#q'))).toBe('');
    page(`<p id="p">${'x'.repeat(200)}</p>`);
    expect(textOf($('#p'))).toBe(`${'x'.repeat(119)}…`);
  });
});

describe('normalizeText', () => {
  it('is the whitespace rule anchors compare with', () => {
    expect(normalizeText(' a\t\n b ')).toBe('a b');
  });
});

describe('resolveAnchor', () => {
  it('finds an element by its selector, with or without text to confirm it', () => {
    page('<button id="go" class="a">Go</button>');
    expect(resolveAnchor({ selector: '#go' })).toEqual({ el: $('#go'), how: 'exact' });
    expect(resolveAnchor({ selector: '#go', text: 'Go' })?.how).toBe('exact');
  });

  it('is null when the selector is wrong and there is no text to confirm a fallback', () => {
    page('<button class="b">Go</button>');
    expect(resolveAnchor({ selector: 'button.a' })).toBeNull();
    expect(resolveAnchor({ selector: 'button.a', html: '<button class="b">' })).toBeNull();
  });

  it('refuses a selector hit whose text changed, rather than a wrong element', () => {
    page('<button id="go">Stop</button>');
    expect(resolveAnchor({ selector: '#go', text: 'Go' })).toBeNull();
  });

  it('finds an element whose classes changed, when exactly one fits the structure and text', () => {
    page('<ul><li class="new">One</li><li class="new">Two</li></ul>');
    const second = document.querySelectorAll('li')[1];
    // positions still pin it down once the classes are stripped
    expect(resolveAnchor({ selector: 'ul > li.old:nth-of-type(2)', text: 'Two' })).toEqual({
      el: second,
      how: 'moved',
    });
    // without a position, both rows are li, but only one has this text
    expect(resolveAnchor({ selector: 'ul > li.old', text: 'Two' })).toEqual({ el: second, how: 'moved' });
  });

  it('is ambiguous, so null, when two elements fit', () => {
    page('<div><button class="x">Edit</button><button class="y">Edit</button></div>');
    expect(resolveAnchor({ selector: 'div > button.gone', text: 'Edit' })).toBeNull();
    expect(resolveAnchor({ selector: 'section > b', text: 'Edit', html: '<button class="x">' })?.el).toBe(
      $('button.x'),
    );
  });

  it('falls back to the tag and exact classes from the recorded html', () => {
    page('<section><span class="tag big">Hi</span><span class="tag">Hi</span></section>');
    const found = resolveAnchor({ selector: 'article > p', text: 'Hi', html: '<span class="tag big">Hi</span>' });
    expect(found).toEqual({ el: $('span.big'), how: 'moved' });
    expect(
      resolveAnchor({ selector: 'article > p', text: 'Hi', html: '<span class="tag small">Hi</span>' }),
    ).toBeNull();
  });

  it('survives a selector that is invalid once the classes are stripped', () => {
    page('<p class="a">Hi</p>');
    expect(resolveAnchor({ selector: '.a > > p', text: 'Hi' })).toBeNull();
  });

  it('looks inside the shadow root named by a >>> selector', () => {
    page('<div id="host"></div>');
    const root = $('#host').attachShadow({ mode: 'open' });
    root.innerHTML = '<button class="renamed">Go</button><button class="x">Other</button>';
    const exact = resolveAnchor({ selector: '#host >>> button.renamed', text: 'Go' });
    expect(exact?.how).toBe('exact');
    const moved = resolveAnchor({ selector: '#host >>> button.old', text: 'Go', html: '<button class="renamed">' });
    expect(moved).toEqual({ el: root.querySelector('button.renamed'), how: 'moved' });
  });

  it('is null when the shadow host is gone', () => {
    page('<p>Go</p>');
    expect(resolveAnchor({ selector: '#host >>> button', text: 'Go' })).toBeNull();
  });
});

describe('resolveAnchor on another address of the same route', () => {
  const title = {
    selector: 'h1.title',
    text: 'Order #1',
    html: '<h1 class="title">Order #1</h1>',
    sibling: true as const,
  };

  it('finds the element by its selector and kind, whatever it says', () => {
    page('<h1 class="title">Order #2</h1>');
    expect(resolveAnchor(title)).toEqual({ el: $('h1'), how: 'exact' });
    expect(resolveAnchor({ ...title, sibling: undefined })).toBeNull();
  });

  it('refuses an element of another kind at that selector', () => {
    page('<div><p class="note">a</p><p class="note paid">b</p></div>');
    const at = { selector: 'div > p:nth-of-type(2)', text: 'b', html: '<p class="note">b</p>', sibling: true as const };
    expect(resolveAnchor(at)).toBeNull();
    expect(resolveAnchor({ ...at, html: '' })).toBeNull();
    expect(resolveAnchor({ ...at, html: '<p class="no' })).toBeNull();
  });

  it('finds a label that moved by its text, when exactly one of its kind has it', () => {
    page('<div><b class="paid">Paid</b><b class="label">Total</b><b class="label">Tax</b></div>');
    const label = { selector: 'div > b:nth-of-type(1)', text: 'Total', html: '<b class="label">Total</b>' };
    expect(resolveAnchor({ ...label, sibling: true })).toEqual({ el: $('.label'), how: 'moved' });
    page('<div><b class="paid">Paid</b><b class="label">Total</b><b class="label">Total</b></div>');
    expect(resolveAnchor({ ...label, sibling: true })).toBeNull();
  });

  it('never goes by structure alone', () => {
    page('<div><h1 class="other">Order #2</h1></div>');
    expect(resolveAnchor({ ...title, selector: 'div > h1.title' })).toBeNull();
    expect(resolveAnchor({ ...title, selector: 'div > h1.title', text: '' })).toBeNull();
  });

  it('finds it with the classes an applied edit replaced gone, as long as one alone fits', () => {
    const at = { ...title, selector: 'h1.title.py-3', html: '<h1 class="title py-3">Order #1</h1>' };
    page('<h1 class="title pt-4 pb-3">Order #2</h1><h1>x</h1>');
    expect(resolveAnchor(at)).toBeNull();
    expect(resolveAnchor({ ...at, changed: ['py-3'] })).toEqual({ el: $('.title'), how: 'moved' });
    page('<h1 class="title pt-4">a</h1><h1 class="title pt-4">b</h1>');
    expect(resolveAnchor({ ...at, changed: ['py-3'] })).toBeNull();
  });
});

it('never takes another element for one it knows only as blocks: they say how long a text is, not which', () => {
  page('<ul><li class="row" data-private>Jane</li><li class="row new" data-private>Mary</li></ul>');
  const text = '████';
  expect(resolveAnchor({ selector: 'li:nth-of-type(2)', text })?.how).toBe('exact');
  expect(resolveAnchor({ selector: 'li.gone.old', text, html: '<li class="row new">' })).toBeNull();
});

describe('certainElement', () => {
  it('is what the selector still finds with its text, never what a fallback finds', () => {
    page('<button class="b">Go</button>');
    expect(certainElement({ selector: 'button.b', text: 'Go' })).toBe($('button'));
    expect(resolveAnchor({ selector: 'button.a', text: 'Go', html: '<button class="b">' })?.how).toBe('moved');
    expect(certainElement({ selector: 'button.a', text: 'Go', html: '<button class="b">' })).toBeNull();
    expect(certainElement({ selector: 'button.b', text: 'Stop' })).toBeNull();
  });

  it('with no text to confirm it, asks for the recorded tag and classes', () => {
    page('<div id="x" class="card"></div>');
    expect(certainElement({ selector: '#x', text: '', html: '<div class="card">' })).toBe($('#x'));
    expect(certainElement({ selector: '#x', text: '', html: '<div class="menu">' })).toBeNull();
    expect(certainElement({ selector: '#x', text: '' })).toBeNull();
  });
});
