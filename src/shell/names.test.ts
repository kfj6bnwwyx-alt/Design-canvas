import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { type EditPages, editPagesFor } from '../model/editPages.ts';
import { formatEditId, recordChange } from '../model/edits.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import {
  elementLabel,
  elementName,
  nameIndex,
  screenName,
  setNumbers,
  shownText,
  tagOf,
  withHeights,
} from './names.ts';

const frame = (id: string, path: string, device: string): FrameModel => ({ id, path, device, x: 0, y: 0 });
const el = (id: string, text: string) =>
  ({
    id,
    tag: 'div',
    selector: `.h${id}`,
    classes: 'card-header px-4',
    text,
    html: '<div>',
    page: '/',
  }) as ElementSnapshot;

describe('names', () => {
  it('names screens by title, path and device', () => {
    expect(screenName(frame('a', '/orders', 'Tablet'), 'Dashboard')).toBe('Dashboard · /orders · Tablet');
    expect(screenName(frame('a', '/', 'Mobile'), '')).toBe('Screen · / · Mobile');
  });

  it('prefers the name someone gave a screen over the page title', () => {
    const named = { ...frame('a', '/orders', 'Tablet'), name: 'Checkout' };
    expect(screenName(named, 'Dashboard')).toBe('Checkout · /orders · Tablet');
  });

  it('names elements by text, else tag and first class, and clips long text', () => {
    expect(elementName('Recent orders', 'div', 'card', '/', 'Laptop')).toBe('Recent orders · / · Laptop');
    expect(elementName('', 'div', 'card-header px-4', '/', 'Laptop')).toBe('div.card-header · / · Laptop');
    expect(elementName('x'.repeat(50), 'p', '', '/', 'Laptop')).toMatch(/^x{31}… · \//);
    // The edits list names an element without its page.
    expect(elementLabel('Recent orders', 'div', 'card')).toBe('Recent orders');
    expect(elementLabel('', 'div', 'card-header px-4')).toBe('div.card-header');
    expect(tagOf('<h2 class="t">')).toBe('h2');
    expect(tagOf('')).toBe('element');
  });

  it('indexes screens, edited and selected elements, numbering repeats', () => {
    const frames = [frame('a', '/', 'Laptop'), frame('b', '/', 'Laptop')];
    const ctx = { framework: 'react' as const, css: 'none' as const, idFor: () => formatEditId(4, 'tst0') };
    const edits = recordChange(
      [],
      el('1', 'Recent orders'),
      'gap',
      { from: '0px', to: '4px' },
      { from: '0px', to: '4px' },
      ctx,
      null,
      'a',
    );
    const index = nameIndex(
      frames,
      { a: 'Home', b: 'Home' },
      { kind: 'element', frameId: 'b', el: el('2', 'Total') },
      edits,
    );
    expect(index.map((n) => [n.name, n.editId])).toEqual([
      ['Home · / · Laptop', undefined],
      ['Home · / · Laptop (2)', undefined],
      ['Recent orders · / · Laptop', 'e_tst0_04'],
      ['Total · / · Laptop', undefined],
    ]);
  });
});

describe('nameIndex on a param route', () => {
  it('gives a screen the route its page is on, and none to one kept apart or off it', () => {
    const frames = [frame('a', '/orders/1', 'Laptop'), frame('b', '/about', 'Laptop')];
    const known = { paths: [], patterns: ['/orders/:id'] };
    const routes = (pages?: EditPages) => nameIndex(frames, {}, null, [], pages).map((n) => n.route);
    expect(routes(editPagesFor(known))).toEqual(['/orders/:id', undefined]);
    expect(routes(editPagesFor({ ...known, apart: ['/orders/:id'] }))).toEqual([undefined, undefined]);
    expect(routes()).toEqual([undefined, undefined]);
  });
});

describe('withHeights', () => {
  const frames = [frame('a', '/orders', 'Laptop'), { ...frame('b', '/long', 'Mobile'), height: 900 }];
  const names = nameIndex(frames, {}, null, []);

  it('gives each screen the height it has on the board: fitted, else set, else its device’s', () => {
    const heights = withHeights(names, frames, { a: { width: 1280, height: 2345.4 } }).map((n) => n.height);
    // The first is fitted, the second is the one set.
    expect(heights).toEqual([2345, 900]);
    expect(withHeights(names, frames, {}).map((n) => n.height)).toEqual([800, 900]);
  });

  it('leaves what is not a screen as it was', () => {
    const element = { name: 'E', kind: 'element' as const, page: '/', device: 'Laptop', frameId: 'a' };
    expect(withHeights([element], frames, {})).toEqual([element]);
  });
});

describe('set numbers', () => {
  const inSet = (id: string, device: string, sizeSet?: string): FrameModel => ({
    ...frame(id, '/a', device),
    ...(sizeSet && { sizeSet }),
  });
  const frames = [
    inSet('a', 'Laptop', 'x'),
    inSet('b', 'Laptop'),
    inSet('c', 'Tablet', 'y'),
    inSet('d', 'Mobile', 'x'),
    inSet('e', 'Mobile', 'y'),
    inSet('f', 'Mobile', 'lone'),
  ];

  it('numbers sets from 1 in board order, none for a screen alone or a set of one', () => {
    expect([...setNumbers(frames)]).toEqual([
      ['x', 1],
      ['y', 2],
    ]);
    expect(nameIndex(frames, {}, null, []).map((n) => n.set)).toEqual([1, undefined, 2, 1, 2, undefined]);
  });

  it('never gives out the internal id', () => {
    expect(JSON.stringify(nameIndex(frames, {}, null, []))).not.toContain('"sizeSet"');
  });
});

describe('shownText', () => {
  it('is the text as laid out, else the text', () => {
    expect(shownText({ text: 'Orders12 new', shown: 'Orders 12 new' })).toBe('Orders 12 new');
    expect(shownText({ text: 'Orders' })).toBe('Orders');
  });
});
