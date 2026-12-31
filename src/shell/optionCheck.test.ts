import { describe, expect, it } from 'vitest';
import type { MatchRead } from '../shared/makeComponent.ts';
import { type PlaceLook, whole } from '../shared/placeLook.ts';
import { looks, match, styled } from './makeForm.testing.ts';
import { type CellLooks, compareCells, optionHeadline, optionNotes } from './optionCheck.ts';

const OPTION = '/__canvas-draft/button-roomy';
const SHEET = '/.canvas-sheet/Button.html';
const OWN = ['http://localhost:4401', 'http://localhost:4402'];
const cell = (page: string, look: PlaceLook): MatchRead => match('[data-canvas-cell]', '', { page, look });
type Read = Record<string, PlaceLook | null>;
const side = (page: string, read: Read): CellLooks => ({
  own: OWN,
  cells: new Map(Object.entries(read).map(([name, look]) => [name, look && cell(page, look)])),
});
const compared = (option: Read, sheet: Read) => compareCells(side(OPTION, option), side(SHEET, sheet));
const Save = looks('Save');
/** How one is with its words drawn in `element` of another size. */
const taller = (look: PlaceLook): PlaceLook => ({
  ...look,
  elements: look.elements.map((el, i) => (i === 1 ? { ...el, box: [0, 0, 100, 30] } : el)),
});
const pictured = (...pictures: string[]): PlaceLook => ({ ...Save, pictures });
const setOf = (...sets: string[]): PlaceLook => ({ ...Save, sets });
const linked = (href: string): PlaceLook => ({ ...Save, links: [href] });
/** One with nothing in it but what takes no room. */
const Empty: PlaceLook = {
  ...looks(''),
  elements: Save.elements.map((el, i) => (i ? { ...el, box: [0, 0, 100, 0] } : el)),
};
/** `match` with more said of it than how it looks. */
const more = (read: Read, name: string, says: Partial<MatchRead>, page = SHEET): CellLooks => {
  const all = side(page, read);
  return { ...all, cells: new Map([...all.cells].map(([n, m]) => [n, m && n === name ? { ...m, ...says } : m])) };
};

describe('compareCells', () => {
  it('is alike where every cell is', () => {
    const got = compared({ a: Save, b: Save }, { a: Save, b: Save });
    expect(got).toEqual({ same: 2, differ: [], unchecked: [] });
    expect(optionHeadline(got)).toBe('Looks like the option');
  });

  it('lists the cells that differ, and what of each, the sheet’s first', () => {
    const got = compared({ a: Save, b: Save, c: Save }, { a: taller(Save), b: looks('Send'), c: Save });
    expect(got.same).toBe(1);
    expect(got.differ).toEqual([
      { cell: 'a', what: ['p in it: height 30px, the option 20px'] },
      { cell: 'b', what: ['words “Send”, the option “Save”'] },
    ]);
    expect(optionHeadline(got)).toBe('2 parts differ');
    expect(optionHeadline({ ...got, differ: got.differ.slice(1) })).toBe('1 part differs');
  });

  it('doesn’t go by the cell’s own box, which its neighbours’ widths give it', () => {
    const wide = { ...Save, elements: [{ ...Save.elements[0], box: [0, 0, 300, 90] as never }, Save.elements[1]] };
    expect(compared({ a: Save }, { a: wide }).same).toBe(1);
  });

  it('never says that one built of other elements looks like it', () => {
    const wrapped = {
      ...Save,
      elements: [...Save.elements, { ...Save.elements[1], depth: 2 }],
    };
    const got = compared({ a: wrapped, b: Save }, { a: Save, b: Save });
    expect(got).toEqual({ same: 1, differ: [], unchecked: [{ cell: 'a', why: 'built' }] });
    expect(optionHeadline(got)).toBe('1 looks like the option, 1 not checked');
    expect(optionNotes(got)[0]).toBe(
      'Not checked: a. Built of other elements than the option, so not all could be compared.',
    );
  });

  it('never takes the preview of an edit for the component’s own look', () => {
    const wears = { ...taller(Save), unread: 'preview' as const };
    expect(compared({ a: Save }, { a: wears }).unchecked).toEqual([{ cell: 'a', why: 'preview' }]);
    expect(compared({ a: wears }, { a: Save }).unchecked).toEqual([{ cell: 'a', why: 'preview' }]);
  });

  it('says of a cell that is on one side alone which it is', () => {
    const got = compared({ a: Save, b: null }, { a: null, b: Save });
    expect(got.unchecked).toEqual([
      { cell: 'a', why: 'notOnSheet' },
      { cell: 'b', why: 'notDrawn' },
    ]);
    expect(optionHeadline(got)).toBe('2 not checked');
  });

  it('makes addresses whole first: a draft is served elsewhere, and what a dev server adds is no part of one', () => {
    const drawn = pictured('http://localhost:4401/src/logo.svg', '#mark', 'M0 0h8');
    const live = pictured('../src/logo.svg?t=1723', '#mark', 'M0 0h8');
    expect(compared({ a: drawn }, { a: live }).same).toBe(1);
    const set = setOf('/a.png 1x, /b.png 2x');
    expect(compared({ a: set }, { a: setOf('http://localhost:4401/a.png 1x,/b.png 2x') }).same).toBe(1);
    expect(compared({ a: set }, { a: setOf('/a.png 1x, /c.png 2x') }).differ).toHaveLength(1);
    expect(compared({ a: linked('/orders') }, { a: linked('http://localhost:4402/orders') }).same).toBe(1);
    expect(compared({ a: linked('/orders') }, { a: linked('https://elsewhere.example/orders') }).differ).toHaveLength(
      1,
    );
    const back = (url: string) => styled(Save, { 'background-image': `url("${url}")` });
    const same = compared({ a: back('http://localhost:4402/x.png') }, { a: back('http://localhost:4401/x.png?t=9') });
    expect(same.same).toBe(1);
    expect(compared({ a: back('/x.png') }, { a: back('/y.png') }).differ).toHaveLength(1);
  });

  it('takes an address for the same that is written the same on both, or comes to the same from each page', () => {
    for (const href of ['?page=2', '#more', 'orders/1', './a', ''])
      expect(compared({ a: linked(href) }, { a: linked(href) }).same, href).toBe(1);
    // The option is made of a copy of the sheet, whose addresses were made whole there.
    expect(compared({ a: linked(`${SHEET}?page=2`) }, { a: linked('?page=2') }).same).toBe(1);
    expect(compared({ a: linked(`http://localhost:4401${SHEET}#more`) }, { a: linked('#more') }).same).toBe(1);
    expect(compared({ a: linked('?page=2') }, { a: linked('?page=3') }).differ).toHaveLength(1);
    expect(compared({ a: linked('#more') }, { a: linked('#less') }).differ).toHaveLength(1);
  });

  it('never takes the commas in one picture’s address for several pictures', () => {
    for (const src of ['https://res.example/image/upload/w_200,h_200/face.jpg', 'a.jpg?crop=faces,top']) {
      const whole = new URL(src, `http://localhost:4401${SHEET}`).href;
      expect(compared({ a: pictured(whole) }, { a: pictured(src) }).same, src).toBe(1);
      expect(compared({ a: setOf(`${whole} 2x`) }, { a: setOf(`${src} 2x`) }).same, src).toBe(1);
    }
    expect(compared({ a: pictured('/a,b.jpg') }, { a: pictured('/a,c.jpg') }).differ).toHaveLength(1);
  });

  it('can’t tell two copies of a picture apart, nor two addresses that were cut short', () => {
    const back = (url: string) => styled(Save, { 'background-image': whole(`url("${url}")`, 640) });
    const got = compared(
      { a: pictured('data:image/webp;base64,AA'), b: back('data:image/webp;base64,AA') },
      { a: pictured('blob:http://localhost:4401/1'), b: back('data:image/png;base64,BB') },
    );
    expect(got.unchecked.map(({ why }) => why)).toEqual(['picture', 'picture']);
    const long = (end: string) => linked(whole(`/orders?q=${'x'.repeat(400)}${end}`));
    expect(compared({ a: long('1') }, { a: long('2') }).unchecked).toEqual([{ cell: 'a', why: 'link' }]);
    expect(optionNotes(compared({ a: long('1') }, { a: long('2') }))[0]).toBe(
      'Not checked: a. A link in it has too long an address to compare to its end.',
    );
    const far = (end: string) => `/image?q=${'x'.repeat(800)}${end}`;
    const styledBack = (url: string) => styled(Save, { 'background-image': whole(`url("${url}")`) });
    for (const drawn of [(end: string) => pictured(whole(far(end))), (end: string) => styledBack(far(end))]) {
      const pictures = compared({ a: drawn('1') }, { a: drawn('2') });
      expect(pictures.unchecked).toEqual([{ cell: 'a', why: 'longPicture' }]);
      expect(optionNotes(pictures)[0]).toBe(
        'Not checked: a. A picture in it has too long an address to compare to its end.',
      );
    }
  });

  it('never says that two that draw nothing look alike, and that one that did has gone', () => {
    expect(compared({ a: Empty }, { a: Empty }).unchecked).toEqual([{ cell: 'a', why: 'nothing' }]);
    expect(compared({ a: Save }, { a: Empty }).differ).toEqual([
      { cell: 'a', what: ['shows nothing, where the option had something'] },
    ]);
    const bare = { ...Empty, elements: Empty.elements.slice(0, 1) };
    expect(compared({ a: Save }, { a: bare }).differ).toHaveLength(1);
    expect(compared({ a: bare }, { a: Save }).differ).toEqual([
      { cell: 'a', what: ['shows something, where the option had nothing'] },
    ]);
    // What is private may show, though none of it was read.
    const shut = { ...bare, unread: 'private' as const };
    expect(compared({ a: shut }, { a: shut }).unchecked).toMatchObject([{ why: 'private' }]);
  });

  it('says of one that is still being drawn, or is there twice, that it was not checked', () => {
    const option = side(OPTION, { a: Save });
    expect(compareCells(option, more({ a: looks('…') }, 'a', { drawing: true })).unchecked).toEqual([
      { cell: 'a', why: 'drawing' },
    ]);
    expect(compareCells(more({ a: Save }, 'a', { twice: true }, OPTION), side(SHEET, { a: Save })).unchecked).toEqual([
      { cell: 'a', why: 'twice' },
    ]);
  });

  it('leaves out what hangs on a font that didn’t load, and tells the rest', () => {
    const bold = (look: PlaceLook) => styled(look, { 'font-weight': '700' });
    const without = { ...bold(Save), fonts: ['Inter 700'] };
    expect(compared({ a: without }, { a: taller(Save) })).toEqual({
      same: 0,
      differ: [],
      unchecked: [{ cell: 'a', why: 'font' }],
      sizeless: ['a'],
    });
    expect(compared({ a: without }, { a: styled(taller(Save), { color: 'red' }) }).differ[0].what).toEqual([
      'color red, the option 0px',
      'p in it: color red, the option 0px',
    ]);
  });

  it('goes by the boxes there are for how round a corner is, though a font is missing', () => {
    const round = (look: PlaceLook, radius: string): PlaceLook => ({
      ...look,
      elements: look.elements.map((el, i) => ({ ...el, style: i })),
      styles: [look.styles[0], styled(look, { 'border-radius': radius }).styles[0]],
    });
    const without = (radius: string) => ({ ...round(Save, radius), fonts: ['Inter 700'] });
    expect(compared({ a: without('20px') }, { a: round(Save, '9999px') }).unchecked).toMatchObject([{ why: 'font' }]);
    expect(compared({ a: without('4px') }, { a: round(Save, '9999px') }).differ).toHaveLength(1);
  });

  it('can’t tell a picture that was written into the option from the file it is of', () => {
    const data = whole(`data:image/png;base64,${'A'.repeat(500)}`);
    const got = compared({ a: pictured(data), b: pictured(data) }, { a: pictured('/logo.png'), b: pictured(data) });
    expect(got).toEqual({ same: 1, differ: [], unchecked: [{ cell: 'a', why: 'picture' }] });
    const back = (url: string) => styled(Save, { 'background-image': whole(`url("${url}")`) });
    const drawn = back(`data:image/png;base64,${'A'.repeat(500)}`);
    expect(compared({ a: drawn }, { a: back('/x.png') }).unchecked).toEqual([{ cell: 'a', why: 'picture' }]);
    // A long outline cut short is none: another is another.
    const outline = (end: string) => pictured(whole(`M0 0${'h8v8'.repeat(90)}${end}`));
    expect(compared({ a: outline('z') }, { a: outline('h1z') }).differ).toHaveLength(1);
    // What is known to differ is told whatever else can't be.
    expect(compared({ a: pictured(data) }, { a: { ...pictured('/logo.png'), words: 'Send' } }).differ).toHaveLength(1);
  });
});

describe('what is told besides', () => {
  it('is why some weren’t checked, by reason, and what was compared', () => {
    const got = compared({ a: null, b: null, c: Save }, { a: Save, b: Save, c: Save });
    expect(optionNotes(got)).toEqual([
      'Not checked: a, b. The option doesn’t show them.',
      'Compared: what is in each example, by size, place, styles, words, pictures and links.',
    ]);
  });

  it('is that some colours are stronger on a wide screen, where the option had them as hex', () => {
    const [hex, ok] = ['#00a63e', 'oklch(0.627 0.194 149.214)'].map((color) =>
      styled(Save, { 'background-color': color }),
    );
    const got = compared({ a: hex, b: Save }, { a: ok, b: Save });
    expect(optionHeadline(got)).toBe('Looks like the option');
    const note =
      'Some colours are stronger on a wide-gamut screen in the option or in the component: the other has them as hex or rgb().';
    expect(optionNotes(got)).toEqual([
      note,
      'Compared: what is in each example, by size, place, styles, words, pictures and links.',
    ]);
    expect(optionNotes(compared({ a: Save }, { a: Save })).join()).not.toContain('gamut');
    // One whose sizes can't be compared had its colours compared all the same.
    expect(optionNotes(compared({ a: { ...hex, fonts: ['Inter 700'] } }, { a: ok }))).toContain(note);
  });

  it('is that sizes and places were left out where a font is missing', () => {
    const without = { ...Save, fonts: ['Inter 700'] };
    const red = styled(taller(Save), { color: 'red' });
    const all = compared({ a: without, b: without }, { a: red, b: red });
    expect(all.differ).toHaveLength(2);
    expect(optionNotes(all)).toEqual([
      'Compared: what is in each example, by styles, words, pictures and links. Sizes and places were left out, since a font is missing.',
    ]);
    const some = compared({ a: without, b: Save, c: without }, { a: red, b: Save, c: Save });
    expect(optionNotes(some)).toEqual([
      'Not checked: c. A font the option uses didn’t load in it, so its letters, sizes and places weren’t compared.',
      'Compared: what is in each example, by size, place, styles, words, pictures and links. Of a, sizes and places were left out, since a font is missing.',
    ]);
  });
});
