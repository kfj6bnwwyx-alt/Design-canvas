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
    const drawn = pictured('http://localhost:4401/src/logo.svg', '#mark', 'M0 0h8', '/a.png 1x, /b.png 2x');
    const live = pictured('../src/logo.svg?t=1723', '#mark', 'M0 0h8', 'http://localhost:4401/a.png 1x,/b.png 2x');
    expect(compared({ a: drawn }, { a: live }).same).toBe(1);
    const linked = (href: string) => ({ ...Save, links: [href] });
    expect(compared({ a: linked('/orders') }, { a: linked('http://localhost:4402/orders') }).same).toBe(1);
    expect(compared({ a: linked('/orders') }, { a: linked('https://elsewhere.example/orders') }).differ).toHaveLength(
      1,
    );
    const back = (url: string) => styled(Save, { 'background-image': `url("${url}")` });
    const same = compared({ a: back('http://localhost:4402/x.png') }, { a: back('http://localhost:4401/x.png?t=9') });
    expect(same.same).toBe(1);
    expect(compared({ a: back('/x.png') }, { a: back('/y.png') }).differ).toHaveLength(1);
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
});
