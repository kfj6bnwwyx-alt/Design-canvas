// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { isPlaceLook, MAX_LOOK_ELEMENTS } from '../shared/placeLook.ts';
import { compareLooks } from '../shell/compareLooks.ts';
import { leaveOut } from './pagePrivate.ts';
import { readLook } from './readLook.ts';

const look = (html: string, wears?: (el: Element) => boolean) => {
  document.body.innerHTML = html;
  return readLook(document.querySelector('.m') as Element, wears);
};
/** What is said of a page that was one and is the other. */
const between = (before: string, after: string) => compareLooks(look(before), look(after));
const SAME = { what: [], unsure: null, onlyWords: false };
const LONG = 'word '.repeat(80);

afterEach(() => void leaveOut([]));

describe('words', () => {
  it('reads what a component writes in several pieces as the words they make', () => {
    const before = look('<div class="m"><p>£20</p></div>');
    const after = look('<div class="m"><p></p></div>');
    expect(compareLooks(before, after).what).toEqual(['words “”, was “£20”']);
    document.querySelector('p')?.append('£', '20');
    expect(compareLooks(before, readLook(document.querySelector('.m') as Element))).toEqual(SAME);
  });

  it('reads them in the order they are read, and takes blocks for a space', () => {
    expect(look('<div class="m">a <b>b</b> c<p>d</p>e<br>f <span style="display: inline">g</span>h</div>').words).toBe(
      'a b c d e f gh',
    );
    expect(between('<div class="m">a<p>b</p></div>', '<div class="m"><p>b</p>a</div>').what).toEqual([
      'words “b a”, was “a b”',
    ]);
    // Of other elements, and so not compared any further, but never with words that changed.
    expect(between('<div class="m">20 euros</div>', '<div class="m"><b>20</b> euros</div>')).toEqual({
      ...SAME,
      unsure: 'built',
    });
  });

  it('tells two long texts apart by their ends', () => {
    const got = between(`<div class="m">${LONG}one</div>`, `<div class="m">${LONG}two</div>`);
    expect(got).toMatchObject({ onlyWords: true, unsure: null });
    expect(got.what).toHaveLength(1);
    expect(between(`<div class="m">${LONG}one</div>`, `<div class="m">${LONG}one</div>`)).toEqual(SAME);
  });
});

describe('what is inside', () => {
  it('compares the look of each element in it', () => {
    const at = (style: string) => `<div class="m"><h3 style="${style}">Lamp</h3></div>`;
    expect(between(at('font-weight: 700'), at('font-weight: 400')).what).toEqual([
      'h3 in it: font-weight 400, was 700',
    ]);
    expect(between(at('font-family: serif'), at('font-family: sans-serif')).what).toHaveLength(1);
    expect(between(at('font-weight: 700'), at('font-weight: 700'))).toEqual(SAME);
  });

  it('sees each style that shows though no box, word or colour is another', () => {
    const at = (style: string) => `<div class="m"><p style="${style}">A</p></div>`;
    for (const [prop, before, after] of [
      ['backdrop-filter', 'blur(4px)', 'none'],
      ['background-blend-mode', 'multiply', 'normal'],
      ['background-clip', 'text', 'border-box'],
      ['background-position', '10px 10px', '0px 0px'],
      ['background-repeat', 'no-repeat', 'repeat'],
      ['background-size', 'cover', 'auto'],
      ['clip-path', 'circle(50%)', 'none'],
      ['filter', 'blur(4px)', 'none'],
      ['list-style-type', 'disc', 'none'],
      ['mask-image', 'linear-gradient(red, blue)', 'none'],
      ['mask-size', 'cover', 'auto'],
      ['mix-blend-mode', 'multiply', 'normal'],
      ['object-fit', 'cover', 'fill'],
      ['object-position', '0px 0px', '50% 50%'],
      ['outline-style', 'solid', 'none'],
      ['rotate', '180deg', 'none'],
      ['text-overflow', 'ellipsis', 'clip'],
      ['text-shadow', '1px 1px red', 'none'],
      ['transform', 'rotate(180deg)', 'none'],
      ['white-space', 'nowrap', 'normal'],
      ['z-index', '2', '1'],
    ])
      expect(between(at(`${prop}: ${before}`), at(`${prop}: ${after}`)).what, prop).toEqual([
        `p in it: ${prop} ${after}, was ${before}`,
      ]);
  });

  it('says a colour once, where others only follow it', () => {
    const at = (color: string) =>
      `<div class="m"><p style="color: ${color}; outline-color: ${color}; text-decoration-color: ${color}">A</p></div>`;
    expect(between(at('red'), at('blue')).what).toEqual(['p in it: color blue, was red']);
  });

  it('compares pictures, drawings and links whole', () => {
    const img = (src: string) => `<div class="m"><img src="${src}"></div>`;
    const long = `data:image/png;base64,${'A'.repeat(400)}`;
    expect(between(img(`${long}x`), img(`${long}y`)).what).toEqual(['a picture in it']);
    const svg = (d: string) => `<div class="m"><svg><path d="${d}"/></svg></div>`;
    expect(between(svg('M0 0'), svg('M1 1')).what).toEqual(['a picture in it']);
    expect(between('<div class="m"><a href="/a">x</a></div>', '<div class="m"><a href="/b">x</a></div>').what).toEqual([
      'a link in it',
    ]);
  });

  it('tells the addresses of a set apart from one with a comma in it', () => {
    const html = '<picture class="m"><source srcset="/a.png 1x, /b.png 2x"><img src="/w_2,h_2/a.png"></picture>';
    expect(look(html)).toMatchObject({ pictures: ['/w_2,h_2/a.png'], sets: ['/a.png 1x, /b.png 2x'] });
    expect(look('<p class="m"><img src="/a.png"></p>').sets).toBeUndefined();
  });

  it('sees a field that went, or says something else, and never what is typed in one', () => {
    const field = (more: string) => `<form class="m"><input ${more}></form>`;
    expect(between(field('placeholder="Email"'), '<form class="m"></form>').what).toEqual(['words “”, was “Email”']);
    expect(JSON.stringify(look(field('value="hunter2"')))).not.toContain('hunter2');
    expect(JSON.stringify(look('<form class="m"><textarea>mine</textarea></form>'))).not.toContain('mine');
    expect(look(field('type="submit" value="Buy"')).words).toBe('Buy');
  });

  it('is not misled by a field named as what it walks by', () => {
    expect(look('<form class="m"><input name="firstChild"><b>ok</b></form>').words).toBe('ok');
  });
});

describe('what could not all be read', () => {
  it('says so of what is private, and reads none of it', () => {
    const html = '<div class="m"><p>open</p><p class="note" data-canvas-private>secret<b>too</b></p></div>';
    expect(look(html)).toMatchObject({ unread: 'private', words: 'open' });
    expect(look('<div data-private><p class="m">secret</p></div>')).toMatchObject({ unread: 'private', words: '' });
    leaveOut(['.note']);
    expect(look('<div class="m"><p class="note">secret</p></div>')).toMatchObject({ unread: 'private', words: '' });
  });

  it('says so of a page in it, a film, a drawing by script, and more than it reads', () => {
    for (const tag of ['iframe', 'video', 'canvas'])
      expect(look(`<div class="m"><${tag}></${tag}></div>`).unread).toBe('closed');
    const many = look(`<div class="m">${'<i>x</i>'.repeat(400)}</div>`);
    expect(many.unread).toBe('long');
    expect(many.elements).toHaveLength(MAX_LOOK_ELEMENTS);
    expect(isPlaceLook(many)).toBe(true);
  });

  it('says so of one with an edit’s preview on it, in it or around it', () => {
    const html = '<main><div class="m"><p>x</p></div></main><footer></footer>';
    for (const tag of ['main', 'div', 'p']) expect(look(html, (el) => el.localName === tag).unread).toBe('preview');
    expect(look(html, (el) => el.localName === 'footer').unread).toBeUndefined();
  });

  it('says a preview before any other reason, wherever in it that is: only a preview makes a difference untrue', () => {
    const wears = (el: Element) => el.localName === 'b';
    for (const html of [
      '<div class="m"><p data-private>x</p><b>y</b></div>',
      '<div class="m"><p data-private>x<b>y</b></p></div>',
      `<div class="m">${'<i>x</i>'.repeat(400)}<b>y</b></div>`,
    ])
      expect(look(html, wears).unread).toBe('preview');
  });
});

it('is refused from a page when it isn’t one the inspector would give', () => {
  const good = look('<div class="m"><p>x</p></div>');
  expect(isPlaceLook(good)).toBe(true);
  const [first] = good.elements;
  for (const bad of [
    { words: 'x'.repeat(500) },
    { elements: [] },
    { elements: [{ ...first, style: 99 }] },
    { elements: [{ ...first, box: [0, 0, 1, Number.NaN] }] },
    { styles: [['x']] },
    { pictures: [3] },
    { unread: 'whatever' },
  ])
    expect(isPlaceLook({ ...good, ...bad }), JSON.stringify(bad)).toBe(false);
});
