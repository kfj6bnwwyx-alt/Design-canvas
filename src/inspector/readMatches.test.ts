// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  isMatchRead,
  MAX_READ_MATCHES,
  MAX_READ_PARTS,
  MAX_READ_VALUE,
  type MatchRead,
} from '../shared/makeComponent.ts';
import { STYLE_PROPS } from '../shared/protocol.ts';
import { whatVaries } from '../shell/whatVaries.ts';
import { leaveOut } from './pagePrivate.ts';
import { readAgain, readMatches } from './readMatches.ts';

const $$ = (sel: string) => [...document.querySelectorAll(sel)];
const read = (html: string, sel = '.m') => {
  document.body.innerHTML = html;
  return readMatches($$(sel));
};
const said = (html: string) => read(html)[0].parts.map((p) => `${p.path}|${p.kind}|${p.value}|${p.hint}`);
const words = (html: string) => said(html).filter((s) => !s.includes('|colour|'));

beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => void leaveOut([]));

describe('reading what is alike', () => {
  it('reads the words, pictures and links by where they are in each', () => {
    expect(
      words(`<li class="m"><h3>Lamp</h3><div><span class="order-price sm"> $40
        </span><img src="/lamp.png"></div><a href="/lamp">See</a> now</li>`),
    ).toEqual([
      '|text|now|li',
      '0|text|Lamp|h3',
      '1.0|text|$40|order-price',
      '1.1|image|/lamp.png|img',
      '2|link|/lamp|a',
      '2|text|See|a',
    ]);
  });

  it('reads the colour of words and of a ground', () => {
    const parts = read('<p class="m" style="color: red; background-color: blue">Hi</p>')[0].parts;
    expect(parts.filter((p) => p.kind === 'colour')).toEqual([
      { path: '', kind: 'colour', value: 'red', hint: 'color', of: 'p' },
      { path: '', kind: 'colour', value: 'blue', hint: 'background', of: 'p' },
    ]);
  });

  it('gives each its selector, its page, its styles, and the place in the source its page says', () => {
    const [one, two] = read(
      '<main><p class="m" data-canvas-source="src/Home.tsx:3:5">A</p><p class="m" data-canvas-source="nonsense">B</p></main>',
    );
    expect(one).toMatchObject({
      selector: 'body > main > p.m:nth-of-type(1)',
      page: location.pathname,
      source: 'src/Home.tsx:3:5',
    });
    expect(Object.keys(one.styles)).toEqual([...STYLE_PROPS]);
    expect(two.source).toBeUndefined();
    expect(two).toMatchObject({ classes: 'm' });
    expect('around' in two).toBe(false);
    for (const m of [one, two]) expect(isMatchRead(m)).toBe(true);
  });

  it('gives what tells whether one is a component, of one whose page says where it is written', () => {
    const [m] = read(
      '<main data-canvas-source="src/Home.tsx:2:3"><i><p class="m big" data-canvas-source="src/Card.tsx:3:5">A</p></i></main>',
    );
    expect(m).toMatchObject({ classes: 'm big', around: 'src/Home.tsx:2:3' });
    expect(isMatchRead(m)).toBe(true);
    expect(isMatchRead({ ...m, around: '/etc/passwd' })).toBe(false);
    expect(isMatchRead({ ...m, classes: 7 })).toBe(false);
  });

  it('reads nothing a person typed, nor what is marked private', () => {
    const html = `<form class="m"><input type="password" value="hunter2"><input value="me"><textarea>mine</textarea>
      <select><option>picked</option></select><p data-canvas-private>secret<b>too</b></p><i class="note">out</i><b>ok</b></form>`;
    expect(words(html)).toEqual(['5|text|out|note', '6|text|ok|b']);
    leaveOut(['.note']);
    expect(words(html)).toEqual(['6|text|ok|b']);
    expect(said(`<div data-private><p class="m">secret</p></div>`)).toEqual([]);
  });

  it('says that there is something it doesn’t read, and that a long value was cut', () => {
    const [plain] = read('<div class="m"><p>x</p></div>');
    expect(plain.hidden ?? plain.more).toBeUndefined();
    for (const inside of ['<input>', '<p data-private>x</p>'])
      expect(read(`<div class="m">${inside}</div>`)[0].hidden).toBe(true);
    expect(read('<div data-private><p class="m">x</p></div>')[0].hidden).toBe(true);
    expect(read(`<div class="m"><p>${'y'.repeat(400)}</p></div>`)[0].more).toBe(true);
    expect(read(`<div class="m"><img src="/${'y'.repeat(400)}.png"></div>`)[0].more).toBe(true);
  });

  it('reads what is said of a picture or a button, and a drawing by its name', () => {
    expect(
      words(
        '<li class="m"><img src="/a.png" alt="Lamp"><button aria-label="Buy"><svg><use href="#cart"/></svg></button></li>',
      ),
    ).toEqual(['0|image|/a.png|img', '0|text|Lamp|alt', '1|text|Buy|aria-label', '1.0.0|image|#cart|use']);
  });

  it('is not misled by a field named as what it walks by', () => {
    expect(words('<form class="m"><input name="children"><input name="childNodes"><b>ok</b></form>')).toEqual([
      '2|text|ok|b',
    ]);
  });

  it('stops at its limits', () => {
    expect(read('<p class="m">x</p>'.repeat(60))).toHaveLength(MAX_READ_MATCHES);
    const [m] = read(`<div class="m">${`<p>${'y'.repeat(400)}</p>`.repeat(60)}</div>`);
    expect(m.parts).toHaveLength(MAX_READ_PARTS);
    expect(m.parts[0].value).toHaveLength(MAX_READ_VALUE);
    expect(m.more).toBe(true);
    expect(read('<p class="m">x</p>')[0].more).toBeUndefined();
  });
});

describe('what varies between them', () => {
  const found = (html: string) => whatVaries(read(html)).filter((v) => v.kind === 'text');
  const said = (html: string) => found(html).map((v) => [v.name, v.values, v.unpaired ?? v.missing ?? false]);
  const card = (...ps: string[]) => `<div class="m">${ps.map((p) => `<p class="text-lg">${p}</p>`).join('')}</div>`;

  it('pairs no parts that only a tag names where some have more of them than others', () => {
    expect(said(card('New', 'Lamp') + card('Desk') + card('Chair'))).toEqual([
      ['text', ['New'], true],
      ['text2', ['Lamp'], true],
      ['text3', ['Desk', 'Chair'], true],
    ]);
    expect(found(card('New', 'Lamp') + card('Desk')).every((v) => v.unpaired)).toBe(true);
  });

  it('pairs them where each has as many, or a class says what they are', () => {
    expect(said(card('Lamp', '£1') + card('Desk', '£2'))).toEqual([
      ['text', ['Lamp', 'Desk'], false],
      ['text2', ['£1', '£2'], false],
    ]);
    const named = (extra: string, name: string) => `<div class="m"><p class="card-title">${name}</p>${extra}</div>`;
    expect(said(named('<i>new</i>', 'Lamp') + named('', 'Desk'))).toEqual([
      ['cardTitle', ['Lamp', 'Desk'], false],
      ['text', ['new'], true],
    ]);
  });

  it('goes by each element a part is in, not by its own alone', () => {
    const deep = (...ps: string[]) =>
      `<div class="m"><div>${ps.map((p) => `<p>${p}</p>`).join('')}</div><b>same</b></div>`;
    expect(said(deep('New', 'Lamp') + deep('Desk')).every(([, , apart]) => apart)).toBe(true);
    // What is after them still lines up, and is the same.
    expect(said(deep('New', 'Lamp') + deep('Desk')).flatMap(([, values]) => values)).not.toContain('same');
  });

  it('pairs a tag that comes once beside the others in every one, wherever that puts it', () => {
    const titled = (extra: string, name: string, price: string) =>
      `<div class="m">${extra}<div><h3>${name}</h3><p>${price}</p></div></div>`;
    const three = (extra: string) =>
      said(titled(extra, 'Lamp', '£1') + titled('', 'Desk', '£2') + titled('', 'Chair', '£3'));
    expect(three('<span>New</span>')).toEqual([
      ['text', ['New'], true],
      ['title', ['Lamp', 'Desk', 'Chair'], false],
      ['text2', ['£1', '£2', '£3'], false],
    ]);
    // A second of its tag in one of them, though nothing is in it, and which is which isn't known.
    expect(three('<div></div>').every(([, , apart]) => apart)).toBe(true);
    expect(said(titled('<i>New</i>', 'Lamp', '£1') + titled('', '', '£2'))).toContainEqual(['title', ['Lamp'], true]);
    expect(said(titled('<i>New</i>', 'Lamp', '£1') + titled('', 'Lamp', '£1'))).toEqual([['text', ['New'], true]]);
  });

  it('lists no colour that every such part has, and one that some have', () => {
    const coloured = (...colours: string[]) =>
      `<div class="m">${colours.map((c) => `<p style="color: ${c}">x</p>`).join('')}</div>`;
    const colours = (html: string) =>
      whatVaries(read(html))
        .filter((v) => v.kind === 'colour')
        .flatMap((v) => v.values);
    expect(colours(coloured('red', 'red') + coloured('red'))).toEqual([]);
    expect(colours(coloured('blue', 'red') + coloured('red'))).toEqual(['blue', 'red', 'red']);
  });

  it('lists nothing that is the same at its place in every one, whatever else is there', () => {
    expect(said(card('Buy', 'x') + card('Buy'))).toEqual([['text', ['x'], true]]);
  });
});

describe('reading the same ones again', () => {
  const twice = (before: string, after: string) => {
    const at = read(before);
    document.body.innerHTML = after;
    const words = (m: MatchRead) => m.parts.filter((p) => p.kind === 'text').map((p) => p.value);
    return readAgain(at).map((m) => (m ? words(m).join() : null));
  };

  it('finds each by its selector, and by where it is once its classes changed', () => {
    const list = (cls: string) => `<ul><li class="${cls}">A</li><li class="${cls}">B</li></ul>`;
    expect(twice(list('m'), list('m'))).toEqual(['A', 'B']);
    expect(twice(list('m'), list('order-row'))).toEqual(['A', 'B']);
  });

  it('says of each whether what finds it finds others, and whether it is still being drawn', () => {
    const cells = (attrs: string) => `<div data-canvas-cell="a" ${attrs}>A</div><div data-canvas-cell="b">B</div>`;
    const ref = (name: string) => ({ selector: `[data-canvas-cell="${name}"]`, at: '' });
    const again = (html: string, arrived: boolean, isSheet = false) => {
      document.body.innerHTML = html;
      return readAgain([ref('a')], undefined, { arrived, isSheet })[0];
    };
    expect(again(cells(''), true)).not.toHaveProperty('drawing');
    expect(again(cells(''), true)).not.toHaveProperty('twice');
    expect(again(cells(''), false)).toMatchObject({ drawing: true });
    // A sheet's page says of each when it is drawn; an option of it may have been written without that.
    expect(again(cells(''), true, true)).toMatchObject({ drawing: true });
    expect(again(cells('data-canvas-cell-ready'), true, true)).not.toHaveProperty('drawing');
    expect(again(cells('data-canvas-cell-error="x"'), true, true)).not.toHaveProperty('drawing');
    expect(again(cells('') + cells(''), true)).toMatchObject({ twice: true });
  });

  it('says that one is gone, in its place among the rest', () => {
    expect(twice('<p class="m">A</p><b class="m">B</b>', '<p class="m">A</p>')).toEqual(['A', null]);
  });

  it('takes no element of another kind for it', () => {
    expect(twice('<p class="m">A</p>', '<div class="n">A</div>')).toEqual([null]);
  });

  it('goes by where it is, where its selector finds another', () => {
    const deep = (cls: string, s: string) =>
      `<section><div><div><div><div><p class="${cls}">${s}</p></div></div></div></div></section>`;
    expect(twice(deep('m', 'A') + deep('m', 'B'), deep('m', 'A') + deep('m', 'B'))).toEqual(['A', 'B']);
  });
});

describe('what a page may answer', () => {
  it('refuses anything over the limits or of another kind', () => {
    const [good] = read('<p class="m">x</p>');
    const part = good.parts[0];
    expect(isMatchRead(good)).toBe(true);
    for (const bad of [
      { source: '/etc/passwd:1:1' },
      { selector: 'x'.repeat(5000) },
      { page: 'x'.repeat(5000) },
      { parts: Array(MAX_READ_PARTS + 1).fill(part) },
      { parts: [{ ...part, value: 'x'.repeat(MAX_READ_VALUE + 1) }] },
      { parts: [{ ...part, path: '../x' }] },
      { parts: [{ ...part, kind: 'script' }] },
      { parts: [{ ...part, among: 'x' }] },
      { parts: [{ ...part, tagOnly: 'yes' }] },
      { parts: [{ ...part, tags: 'x'.repeat(401) }] },
      { parts: [{ ...part, tags: 3 }] },
      { styles: { ...good.styles, color: 3 } },
      { styles: {} },
      { rect: { x: 0, y: 0, width: Number.NaN, height: 1 } },
      { at: 'body p' },
    ])
      expect(isMatchRead({ ...good, ...bad }), JSON.stringify(bad).slice(0, 60)).toBe(false);
  });
});
