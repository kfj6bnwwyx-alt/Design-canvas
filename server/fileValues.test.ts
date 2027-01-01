import { describe, expect, it } from 'vitest';
import { statements } from './detect/sassSource.ts';
import { configValues, sassValues } from './fileValues.ts';

const pairs = (list: { name: string; value: string }[]) => list.map((v) => [v.name, v.value]);

describe('configValues', () => {
  it('lists what a Tailwind 3 theme writes out, the extension over the base', () => {
    const config = `export default {
      theme: {
        spacing: { 18: '4.5rem' },
        extend: {
          colors: { brand: { DEFAULT: '#123456', 500: '#654321' }, bad: makeColor('x') },
          fontSize: { huge: ['3rem', '1'] },
        },
      },
    };`;
    expect(pairs(configValues(config)).sort()).toEqual([
      ['colors.brand', '#123456'],
      ['colors.brand-500', '#654321'],
      ['fontSize.huge', '3rem'],
      ['spacing.18', '4.5rem'],
    ]);
  });

  it('lists nothing for a config with no theme', () => {
    expect(configValues('export default {}')).toEqual([]);
  });
});

describe('sassValues', () => {
  it('lists each variable once, as last written', () => {
    const found = sassValues(['$a: 1px !default;\n$b: $a * 2;', '$a: 4px;'].map(statements));
    expect(pairs(found)).toEqual([
      ['$a', '4px'],
      ['$b', '$a * 2'],
    ]);
  });
});
