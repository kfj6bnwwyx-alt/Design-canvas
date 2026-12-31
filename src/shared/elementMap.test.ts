import { describe, expect, it } from 'vitest';
import {
  boundedNames,
  ELEMENT_MAP_VERSION,
  elementAt,
  firstChildOf,
  forMap,
  MAP_HTML,
  MAP_TEXT,
  MAX_ELEMENT_BYTES,
  MAX_ELEMENTS,
  mapOmitted,
  packMap,
  parentOf,
  parseElementMap,
} from './elementMap.ts';
import { type ElementSnapshot, STYLE_PROPS } from './protocol.ts';

type Box = [x: number, y: number, width: number, height: number];

/** An element as `snapshot` reports one, in a page: its labels from the root down, then its own. */
function el(id: string, labels: string[], [x, y, width, height]: Box, selector = ''): ElementSnapshot {
  const own = labels.at(-1) ?? '';
  const [tagAndId, ...classes] = own.split('.');
  const tag = tagAndId.split('#')[0];
  return {
    id,
    tag,
    selector: selector || own,
    classes: classes.join(' '),
    text: '',
    html: `<${tag}>`,
    page: '/',
    styles: Object.fromEntries(STYLE_PROPS.map((p) => [p, '0px'])) as ElementSnapshot['styles'],
    display: 'block',
    rect: { x, y, width, height },
    ancestors: labels.slice(0, -1),
    overridden: [],
    similar: 1,
  };
}

const map = (elements: unknown[]) => ({ version: ELEMENT_MAP_VERSION, elements });

describe('parseElementMap', () => {
  const body = el('e1', ['body'], [0, 0, 400, 800]);

  it('reads back what was written', () => {
    expect(parseElementMap(JSON.parse(JSON.stringify(map([body]))))).toEqual([body]);
  });

  it('is null for anything that isn’t a map', () => {
    for (const data of [null, [], {}, { version: 2, elements: [] }, { version: 1, elements: {} }, 'x']) {
      expect(parseElementMap(data)).toBeNull();
    }
  });

  it('leaves out an element with any field wrong, or an id seen before', () => {
    const bad = [
      { ...body, id: 'e2', rect: { x: 0, y: 0, width: -1, height: 1 } },
      { ...body, id: 'e3', rect: { x: Number.NaN, y: 0, width: 1, height: 1 } },
      { ...body, id: 'e4', styles: { ...body.styles, gap: 1 } },
      { ...body, id: 'e5', ancestors: 'body' },
      { ...body, id: 'e6', similar: 0 },
      { ...body, id: '' },
      { ...body, id: 'e7', tag: 7 },
      { ...body, id: 'e8', selector: 'x'.repeat(5000) },
      { ...body, text: 'the same id again' },
    ];
    expect(parseElementMap(map([body, ...bad]))).toEqual([body]);
  });

  it('keeps only the fields a snapshot has, with no overrides', () => {
    const [read] = parseElementMap(map([{ ...body, overridden: ['gap'], extra: '<script>' }])) ?? [];
    expect(read).toEqual(body);
  });

  it('cuts text and html short, as they only name an element', () => {
    const [read] = parseElementMap(map([{ ...body, text: 'x'.repeat(500), html: 'y'.repeat(5000) }])) ?? [];
    expect(read.text).toHaveLength(MAP_TEXT);
    expect(read.html).toHaveLength(MAP_HTML);
  });

  it('stops at the most elements a map holds', () => {
    const many = Array.from({ length: MAX_ELEMENTS + 10 }, (_, i) => ({ ...body, id: `e${i}` }));
    expect(parseElementMap(map(many))).toHaveLength(MAX_ELEMENTS);
  });

  it('stops at the most bytes a map holds', () => {
    const big = (i: number) => ({ ...body, id: `e${i}`, classes: 'c'.repeat(1900) });
    const read = parseElementMap(map(Array.from({ length: 2000 }, (_, i) => big(i)))) ?? [];
    expect(read.length).toBeLessThan(2000);
    expect(JSON.stringify(packMap(read)).length).toBeLessThanOrEqual(MAX_ELEMENT_BYTES + 100);
  });

  it('writes each set of styles once, so a page of alike elements keeps far more in the same bytes', () => {
    const many = Array.from({ length: 3000 }, (_, i) => ({ ...body, id: `e${i}` }));
    const file = JSON.parse(JSON.stringify(packMap(many)));
    expect(file.styles).toHaveLength(1);
    expect(parseElementMap(file)).toEqual(many);
    // Written out in full each, they would not have fitted.
    expect(JSON.stringify(many).length).toBeGreaterThan(MAX_ELEMENT_BYTES);
  });

  it('leaves out an element whose styles are no entry of the file’s table, or a bad one', () => {
    const file = packMap([body]);
    for (const styles of [1, -1, 0.5, '0', 'constructor'])
      expect(parseElementMap({ ...file, elements: [{ ...file.elements[0], styles }] })).toEqual([]);
    expect(parseElementMap({ ...file, styles: [{ gap: 1 }] })).toEqual([]);
    expect(parseElementMap({ ...file, styles: 'x' })).toEqual([]);
  });

  it('says how many elements were left out, trusting only a plain count', () => {
    expect(mapOmitted(packMap([body], 12))).toBe(12);
    expect(mapOmitted(packMap([body]))).toBe(0);
    for (const omitted of [-1, 1.5, '3', Number.NaN, 1e12]) expect(mapOmitted({ ...packMap([body]), omitted })).toBe(0);
    expect(mapOmitted(null)).toBe(0);
  });
});

it('keeps an element for the map: short names, its box moved by the page’s scroll, no overrides', () => {
  const kept = forMap({ ...el('e1', ['p'], [1.234, 2, 3.456, 4]), overridden: ['gap'] }, { x: 0, y: 100 });
  expect(kept.rect).toEqual({ x: 1.23, y: 102, width: 3.46, height: 4 });
  expect(kept.overridden).toEqual([]);
});

describe('elementAt', () => {
  const page = el('e1', ['body'], [0, 0, 400, 800]);
  const card = el('e2', ['body', 'div.card'], [0, 0, 200, 200]);
  const button = el('e3', ['body', 'div.card', 'button'], [20, 20, 100, 40]);
  const cover = el('e4', ['body', 'div.cover'], [20, 20, 100, 40]);

  it('gives the innermost element under the point', () => {
    expect(elementAt([page, card, button], { x: 50, y: 30 })).toBe(button);
    expect(elementAt([page, card, button], { x: 150, y: 150 })).toBe(card);
    expect(elementAt([page, card, button], { x: 300, y: 700 })).toBe(page);
  });

  it('gives the later of two the same size, as it’s drawn over the other', () => {
    expect(elementAt([page, card, button, cover], { x: 50, y: 30 })).toBe(cover);
  });

  it('is null off every element', () => {
    expect(elementAt([card], { x: 300, y: 300 })).toBeNull();
    expect(elementAt([], { x: 0, y: 0 })).toBeNull();
  });
});

describe('parent and first child', () => {
  // body > main > (nav > (a, a), div.menu, p), footer; the menu is positioned outside main's box.
  const body = el('b', ['body'], [0, 0, 400, 1000]);
  const main = el('m', ['body', 'main'], [0, 0, 400, 300]);
  const nav = el('n', ['body', 'main', 'nav'], [0, 0, 400, 50]);
  const a1 = el('a1', ['body', 'main', 'nav', 'a'], [0, 0, 50, 50], 'nav > a:nth-of-type(1)');
  const a2 = el('a2', ['body', 'main', 'nav', 'a'], [60, 0, 50, 50], 'nav > a:nth-of-type(2)');
  const menu = el('menu', ['body', 'main', 'div.menu'], [0, 500, 200, 300]);
  const p = el('p', ['body', 'main', 'p'], [0, 60, 400, 100]);
  const footer = el('f', ['body', 'footer'], [0, 900, 400, 100]);
  const all = [body, main, nav, a1, a2, menu, p, footer];

  it('goes by the page’s tree, even for an element outside its parent’s box', () => {
    expect(parentOf(all, menu)).toBe(main);
    expect(parentOf(all, a2)).toBe(nav);
    expect(parentOf(all, footer)).toBe(body);
    expect(parentOf(all, body)).toBeNull();
  });

  it('gives the first child, and none for an element with none', () => {
    expect(firstChildOf(all, main)).toBe(nav);
    expect(firstChildOf(all, nav)).toBe(a1);
    expect(firstChildOf(all, a1)).toBeNull();
    expect(firstChildOf(all, p)).toBeNull();
    expect(firstChildOf(all, footer)).toBeNull();
  });

  it('skips a parent that was left out, to the closest ancestor there is', () => {
    const withoutNav = all.filter((e) => e !== nav);
    expect(parentOf(withoutNav, a1)).toBe(main);
    expect(firstChildOf(withoutNav, main)).toBe(a1);
  });

  it('knows an element by an id its selector names, and by one it can’t', () => {
    const app = el('app', ['body', 'div#app.shell'], [0, 0, 400, 400], '#app');
    const inApp = el('x', ['body', 'div#app.shell', 'span'], [0, 0, 10, 10]);
    const dialog = el('d', ['body', 'div#:r1:.dialog'], [0, 0, 400, 400], 'body > div.dialog');
    const inDialog = el('y', ['body', 'div#:r1:.dialog', 'span'], [0, 0, 10, 10]);
    const list = [body, app, inApp, dialog, inDialog];
    expect(parentOf(list, inApp)).toBe(app);
    expect(parentOf(list, inDialog)).toBe(dialog);
    expect(firstChildOf(list, dialog)).toBe(inDialog);
  });

  it('falls back to boxes when the labels lead nowhere', () => {
    const stray = el('s', ['html-gone', 'span'], [10, 10, 5, 5]);
    expect(parentOf([body, main, stray], stray)).toBe(main);
  });
});

describe('a shape inside an svg', () => {
  const svg = el('e1', ['body', 'svg.icon'], [0, 0, 24, 24]);
  const shape = {
    ...el('e2', ['body', 'svg.icon', 'path'], [4, 4, 12, 12]),
    paint: { fill: 'rgb(255, 0, 0)', stroke: 'none' },
  };

  it('keeps its fill and stroke, and the svg around it is what a click in the gap between shapes finds', () => {
    const read = parseElementMap(map([svg, shape])) ?? [];
    expect(read[1].paint).toEqual({ fill: 'rgb(255, 0, 0)', stroke: 'none' });
    expect(elementAt(read, { x: 20, y: 20 })?.id).toBe('e1');
    expect(elementAt(read, { x: 8, y: 8 })?.id).toBe('e2');
  });

  it('drops a paint that is not two short texts, and keeps the element', () => {
    for (const paint of [{ fill: 'red' }, { fill: 1, stroke: 'x' }, { fill: 'x'.repeat(301), stroke: 'x' }, 'red'])
      expect(parseElementMap(map([{ ...shape, paint }]))?.[0].paint).toBeUndefined();
  });
});

describe('the names behind an element’s values', () => {
  const base = el('e1', ['body', 'p.a'], [0, 0, 10, 10]);

  it('keeps the tokens and classes of the panel’s props, and no others', () => {
    const read = parseElementMap(
      map([
        {
          ...base,
          tokens: { color: '--ink', width: '--wide', 'padding-top': '--pad', overflow: '--clip' },
          setBy: { 'font-size': 'text-lg', color: 'ink', height: 'h-8', 'margin-left': 'ml-2', fill: 'painted' },
        },
      ]),
    );
    expect(read?.[0].tokens).toEqual({ color: '--ink', width: '--wide', 'padding-top': '--pad' });
    expect(read?.[0].setBy).toEqual({
      'font-size': 'text-lg',
      color: 'ink',
      height: 'h-8',
      'margin-left': 'ml-2',
      fill: 'painted',
    });
  });

  it('gives up size and paint before the panel’s other names', () => {
    const props = ['font-size', 'line-height', 'font-weight', 'text-align', 'color', 'background-color'];
    const read = boundedNames(Object.fromEntries(props.map((p) => [p, '--t'])), {
      ...Object.fromEntries(props.map((p) => [p, 'c'])),
      width: 'w',
      fill: 'f',
    });
    expect(Object.keys(read.setBy ?? {})).toEqual(props);
  });

  it('names the box figure’s sides only in the room the panel’s own props leave', () => {
    const panel = ['font-size', 'line-height', 'font-weight', 'text-align', 'color', 'background-color'];
    const tokens = Object.fromEntries(panel.map((p) => [p, '--t']));
    const setBy = {
      ...Object.fromEntries(panel.slice(0, 5).map((p) => [p, 'c'])),
      'padding-top': 'p-4',
      'padding-right': 'p-4',
      'margin-top': 'm-2',
    };
    const read = parseElementMap(map([{ ...base, tokens, setBy }]))?.[0];
    expect(read?.setBy).toEqual({
      ...Object.fromEntries(panel.slice(0, 5).map((p) => [p, 'c'])),
      'padding-top': 'p-4',
    });
  });

  it('leaves out names that are too long, are not a token or a class, or are the wrong kind of thing', () => {
    const read = parseElementMap(
      map([
        {
          ...base,
          tokens: { color: 'ink', 'font-size': `--${'x'.repeat(80)}`, opacity: 5, display: '--ok' },
          setBy: { color: 'two words', 'font-size': '.dot', gap: 'x'.repeat(81), 'font-weight': 7, display: 'flex' },
        },
      ]),
    );
    expect(read?.[0].tokens).toEqual({ display: '--ok' });
    expect(read?.[0].setBy).toEqual({ display: 'flex' });
  });

  it('keeps 12 names at most, the first of the panel’s props, and still reads the element', () => {
    const tokens = Object.fromEntries(
      ['font-size', 'line-height', 'font-weight', 'text-align', 'color', 'background-color', 'border-radius'].map(
        (p) => [p, '--t'],
      ),
    );
    const setBy = Object.fromEntries(
      ['font-size', 'line-height', 'font-weight', 'text-align', 'color', 'background-color', 'border-radius'].map(
        (p) => [p, 'c'],
      ),
    );
    const read = parseElementMap(map([{ ...base, tokens, setBy }]))?.[0];
    expect(Object.keys(read?.tokens ?? {}).length + Object.keys(read?.setBy ?? {}).length).toBe(12);
    expect(read?.tokens?.['font-size']).toBe('--t');
    expect(read?.setBy?.['border-radius']).toBeUndefined();
  });

  it('is nothing for a value that is not an object', () => {
    for (const v of ['--x', ['--x'], 5, null])
      expect(parseElementMap(map([{ ...base, tokens: v, setBy: v }]))?.[0].tokens).toBeUndefined();
  });
});

describe('a long shadow in a map', () => {
  it('is left out by itself, so its element is still recorded', () => {
    const one = el('e1', ['p'], [0, 0, 10, 10]);
    const long = { ...one, styles: { ...one.styles, 'box-shadow': 'x'.repeat(1001) } };
    const [kept] = parseElementMap(packMap([forMap(long)])) ?? [];
    expect(kept?.styles['box-shadow']).toBe('');
  });
});

it('leaves the corners’ tokens out of the map', () => {
  const kept = forMap({ ...el('e1', ['p'], [0, 0, 1, 1]), cornerTokens: { 'border-top-left-radius': '--a' } });
  expect(kept).not.toHaveProperty('cornerTokens');
});

it('leaves out what the element was recorded under, which is the project’s to know', () => {
  expect(forMap({ ...el('e1', ['p'], [0, 0, 1, 1]), leftOut: ['.name'] })).not.toHaveProperty('leftOut');
});
