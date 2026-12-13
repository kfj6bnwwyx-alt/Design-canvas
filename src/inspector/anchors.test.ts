// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeText, resolveAnchor, textOf } from './anchors.ts';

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
