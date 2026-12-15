import { describe, expect, it } from 'vitest';
import { readMap } from './sassMap.ts';

const known = new Map([['a', '1']]);
const named = (name: string) => (name === 'base' ? known : null);
const read = (text: string) => {
  const map = readMap(text, named);
  return map && Object.fromEntries(map);
};

describe('readMap', () => {
  it('reads a map written out, with quoted and bare keys and a trailing comma', () => {
    expect(read('("a": 1, \'b\': rgb(1, 2, 3), 3: 4,)')).toEqual({ a: '1', b: 'rgb(1, 2, 3)', 3: '4' });
    expect(read('()')).toEqual({});
  });

  it('reads a variable, and a merge of two maps, the second winning', () => {
    expect(read('$base')).toEqual({ a: '1' });
    expect(read('map-merge($base, (a: 2, b: 3))')).toEqual({ a: '2', b: '3' });
    expect(read('map.merge((z: 0), $base)')).toEqual({ z: '0', a: '1' });
  });

  it('is null for anything it cannot read', () => {
    for (const text of [
      '$other',
      'map-merge($base)',
      'map-merge($base, $other)',
      '(a 1)',
      'fn((a: 1))',
      '1rem',
      '(a: 1) (b: 2)',
    ]) {
      expect(read(text), text).toBeNull();
    }
  });
});
