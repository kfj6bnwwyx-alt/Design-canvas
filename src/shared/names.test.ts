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
});
