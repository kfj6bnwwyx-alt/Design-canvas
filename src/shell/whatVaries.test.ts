import { describe, expect, it } from 'vitest';
import type { MatchPart, MatchRead } from '../shared/makeComponent.ts';
import { looksVary, whatVaries } from './whatVaries.ts';

const text = (path: string, value: string, hint = 'span'): MatchPart => ({ path, kind: 'text', value, hint });
const match = (...parts: MatchPart[]) => ({ selector: 'li', page: '/', parts }) as unknown as MatchRead;
const brief = (matches: MatchRead[]) => whatVaries(matches).map(({ name, kind, on }) => `${name} ${kind} ${on}`);

describe('what varies between alike elements', () => {
  it('finds the words that differ, and names them by class or tag', () => {
    const row = (no: string, name: string, price: string) =>
      match(text('0', no), text('1', name, 'h3'), text('2', price, 'price'), text('3', 'In stock'));
    const varies = whatVaries([row('1', 'Lamp', '$40'), row('2', 'Chair', '$90'), row('3', 'Desk', '$90')]);
    expect(varies).toEqual([
      { path: '0', kind: 'text', name: 'text', values: ['1', '2', '3'], on: true },
      { path: '1', kind: 'text', name: 'title', values: ['Lamp', 'Chair', 'Desk'], on: true },
      { path: '2', kind: 'text', name: 'price', values: ['$40', '$90'], on: true },
    ]);
  });

  it('numbers those that would have one name', () => {
    expect(brief([match(text('0', 'a'), text('1', 'b')), match(text('0', 'c'), text('1', 'd'))])).toEqual([
      'text text true',
      'text2 text true',
    ]);
    // `text2` may be a name of its own.
    const parts = (n: string) => match(text('0', n, 'text2'), text('1', n), text('2', n));
    expect(whatVaries([parts('a'), parts('b')]).map((v) => v.name)).toEqual(['text2', 'text', 'text3']);
  });

  it('gives none a name that could not be sent', () => {
    for (const hint of ['to-string', 'constructor', 'class', 'key', 'children'])
      expect(whatVaries([match(text('0', 'a', hint)), match(text('0', 'b', hint))])[0].name, hint).toBe('text');
  });

  it('lists a picture, a link and a colour that differ, and nothing that is the same everywhere', () => {
    const of = (src: string, href: string, colour: string) =>
      match(
        { path: '0', kind: 'image', value: src, hint: 'img' },
        { path: '1', kind: 'link', value: href, hint: 'a' },
        { path: '', kind: 'colour', value: colour, hint: 'background' },
        text('1', 'More', 'a'),
      );
    expect(brief([of('/a.png', '/a', 'red'), of('/b.png', '/b', 'blue')])).toEqual([
      'image image true',
      'link link true',
      'background colour true',
    ]);
    expect(whatVaries([of('/a.png', '/a', 'red'), of('/a.png', '/a', 'red')])).toEqual([]);
  });

  it('lists everything, switched off, where there is one: nothing says what differs', () => {
    expect(brief([match(text('0', 'Lamp', 'h3'), text('1', '$40', 'price'))])).toEqual([
      'title text false',
      'price text false',
    ]);
    expect(whatVaries([])).toEqual([]);
  });

  it('compares what lines up where one has more in it, and says that the rest is not in every one', () => {
    const varies = whatVaries([
      match(text('0', 'Lamp'), text('1', 'New', 'badge')),
      match(text('0', 'Chair')),
      match(text('0', 'Desk')),
    ]);
    expect(varies).toEqual([
      { path: '0', kind: 'text', name: 'text', values: ['Lamp', 'Chair', 'Desk'], on: true },
      { path: '1', kind: 'text', name: 'badge', values: ['New'], on: true, missing: true },
    ]);
  });

  it('never matches up two by where they are alone: what goes by another name is not in every one', () => {
    const varies = whatVaries([
      match(text('0', 'Sale', 'badge'), text('1', 'Lamp', 'h3')),
      match(text('0', 'Desk', 'h3')),
    ]);
    expect(varies.map(({ name, values, missing }) => [name, values, missing])).toEqual([
      ['badge', ['Sale'], true],
      ['title', ['Lamp'], true],
      ['title2', ['Desk'], true],
    ]);
    const colour = (of: string, value: string): MatchPart => ({ path: '0', kind: 'colour', value, hint: 'color', of });
    expect(whatVaries([match(colour('h3', 'red')), match(colour('badge', 'blue'))]).every((v) => v.missing)).toBe(true);
  });

  it('claims nothing is missing from one it could not read to its end, or that has something private in it', () => {
    for (const why of [{ more: true as const }, { hidden: true as const }]) {
      const cut = { ...match(text('0', 'Lamp')), ...why };
      expect(whatVaries([match(text('0', 'Lamp'), text('1', 'New')), cut])).toEqual([]);
    }
  });

  it('says which styles and classes differ, less its size and the colours, which are listed already', () => {
    const of = (classes: string, padding: string, width: string, color: string) =>
      ({ ...match(), classes, styles: { 'padding-top': padding, gap: '0px', width, color } }) as unknown as MatchRead;
    const two = [of('card', '4px', '10px', 'red'), of('card  big', '8px', '20px', 'blue')];
    expect(looksVary(two)).toEqual([
      { of: 'classes', line: 'classes: “card”, “card big”' },
      { of: 'padding-top', line: 'padding-top: 4px, 8px' },
    ]);
    expect(looksVary(two.slice(0, 1))).toEqual([]);
    expect(looksVary([two[0], of('card', '4px', '99px', 'red')])).toEqual([]);
    const long = Array.from({ length: 9 }, (_, i) => of('x'.repeat(4000) + i, `${i}px`, '', ''));
    expect(looksVary(long)[1].line).toBe('padding-top: 0px, 1px, 2px, 3px, 4px, and 4 more');
    expect(looksVary(long)[0].line.length).toBeLessThanOrEqual(600);
  });

  it('names a part so that it can be a prop, whatever the page calls it', () => {
    for (const [hint, name] of [
      ['order-title', 'orderTitle'],
      ['Unit_Price', 'unitPrice'],
      ['2x', 'text'],
      ['constructor', 'text'],
      ['class', 'text'],
      ['x'.repeat(90), 'x'.repeat(40)],
    ])
      expect(whatVaries([match(text('0', 'a', hint)), match(text('0', 'b', hint))])[0].name).toBe(name);
  });
});
