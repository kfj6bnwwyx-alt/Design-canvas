import { describe, expect, it } from 'vitest';
import { fieldName } from './fieldName.ts';

describe('fieldName', () => {
  it('says a property in words', () => {
    expect(fieldName('gap')).toBe('Gap');
    expect(fieldName('padding-top')).toBe('Padding top');
    expect(fieldName('border-radius')).toBe('Border radius');
  });
});
