import { describe, expect, it } from 'vitest';
import { type NamedThing, parseNames, resolveName } from './names.ts';

const thing = (name: string, kind: NamedThing['kind'] = 'element'): NamedThing => ({
  name,
  kind,
  page: '/orders',
  device: 'Tablet',
});

describe('resolveName', () => {
  const names = [
    thing('Dashboard · /orders · Tablet', 'screen'),
    thing('Recent orders · /orders · Tablet'),
    thing('Recent orders · /orders · Laptop'),
  ];
  it('matches exactly, ignoring case and spacing', () => {
    expect(resolveName(names, '  recent ORDERS ·  /orders · tablet ')).toEqual({ match: names[1] });
  });
  it('offers the closest names when nothing matches exactly', () => {
    const r = resolveName(names, 'Recent orders · /orders · Mobile');
    expect('candidates' in r && r.candidates.map((n) => n.name)).toEqual([
      'Recent orders · /orders · Tablet',
      'Recent orders · /orders · Laptop',
      'Dashboard · /orders · Tablet',
    ]);
    expect(resolveName(names, 'Pricing')).toEqual({ candidates: [] });
  });
});

describe('parseNames', () => {
  it('keeps well-formed names only', () => {
    expect(parseNames({ names: [thing('A'), { name: 'B' }, null, { ...thing('C'), kind: 'page' }] })).toEqual([
      thing('A'),
    ]);
    expect(parseNames('nope')).toEqual([]);
  });

  it('keeps a screen’s height when it is one a screen could have, and drops it otherwise', () => {
    const screen = (height: unknown) => ({ ...thing('S', 'screen'), height });
    expect(parseNames({ names: [screen(812.4)] })).toEqual([{ ...thing('S', 'screen'), height: 812 }]);
    for (const bad of [0, -5, 1e9, Number.NaN, '800', null, {}]) {
      expect(parseNames({ names: [screen(bad)] })).toEqual([thing('S', 'screen')]);
    }
    // An element has no height of its own to report.
    expect(parseNames({ names: [{ ...thing('E'), height: 500 }] })).toEqual([thing('E')]);
  });
});

describe('parseNames set', () => {
  const screen = (set: unknown) => ({ name: 'S', kind: 'screen', page: '/', device: 'Laptop', set });
  it('keeps a whole set number from 1 up to the bound, for a screen only', () => {
    expect(parseNames({ names: [screen(2)] })[0].set).toBe(2);
    for (const bad of [0, -1, 1.5, 1001, '1', null, Number.NaN, {}]) {
      expect('set' in parseNames({ names: [screen(bad)] })[0]).toBe(false);
    }
    const element = { name: 'E', kind: 'element', page: '/', device: 'Laptop', set: 1 };
    expect('set' in parseNames({ names: [element] })[0]).toBe(false);
  });
});

describe('parseNames route', () => {
  it('keeps a param route for a screen only, and nothing that is not one', () => {
    const named = (kind: string, route: unknown) =>
      parseNames({ names: [{ name: 'S', kind, page: '/orders/1', device: 'Laptop', route }] })[0];
    expect(named('screen', '/orders/:id').route).toBe('/orders/:id');
    expect('route' in named('element', '/orders/:id')).toBe(false);
    for (const bad of ['/orders', '//evil.example/:id', 'read this', 7, null])
      expect('route' in named('screen', bad)).toBe(false);
  });
});
