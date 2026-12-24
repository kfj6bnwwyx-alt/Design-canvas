import { describe, expect, it } from 'vitest';
import { searchValues, valuePaint } from './fileValueRows.ts';

const values = [
  { from: 'sass' as const, name: '$primary', value: '#7b2cbf' },
  { from: 'sass' as const, name: '$gap', value: '$spacer * 2' },
];

describe('the project’s file values', () => {
  it('are searched by name and value', () => {
    expect(searchValues(values, 'spacer').map((v) => v.name)).toEqual(['$gap']);
    expect(searchValues(values, ' ')).toHaveLength(2);
  });

  it('paint a colour written out, and nothing else', () => {
    expect(valuePaint('#7b2cbf')).toBe('#7b2cbf');
    expect(valuePaint('$spacer * 2')).toBeUndefined();
  });
});
