import { describe, expect, it } from 'vitest';
import { parseField, showField, stepPlain, stepStart, typedValue } from './fieldValue.ts';

describe('parseField', () => {
  it('keeps the unit', () => {
    expect(parseField('16px')).toEqual({ n: 16, unit: 'px' });
    expect(parseField('50%')).toEqual({ n: 50, unit: '%' });
    expect(parseField('0.5')).toEqual({ n: 0.5, unit: '' });
    expect(parseField('-4.126px')).toEqual({ n: -4.13, unit: 'px' });
  });

  it('reads a very large length, as rounded-full comes back', () => {
    expect(parseField('3.35544e+07px')?.unit).toBe('px');
  });

  it("isn't fooled by keywords or shorthands", () => {
    expect(parseField('auto')).toBeNull();
    expect(parseField('8px 4px')).toBeNull();
  });
});

describe('showField', () => {
  it("leaves out the field's own unit and shows any other", () => {
    expect(showField({ n: 16, unit: 'px' }, 'px')).toBe('16');
    expect(showField({ n: 50, unit: '%' }, 'px')).toBe('50%');
    expect(showField({ n: 50, unit: '' }, '')).toBe('50');
  });
});

describe('typedValue', () => {
  it('gives a bare number the current unit', () => {
    expect(typedValue('20', 'px')).toBe('20px');
    expect(typedValue('60', '%')).toBe('60%');
    expect(typedValue('60', '')).toBe('60');
  });

  it('keeps a typed unit', () => {
    expect(typedValue('50%', 'px')).toBe('50%');
    expect(typedValue('1.5rem', 'px')).toBe('1.5rem');
    expect(typedValue('1.5REM', 'px')).toBe('1.5rem');
  });

  it("ignores what it can't read", () => {
    expect(typedValue('', 'px')).toBeNull();
    expect(typedValue('big', 'px')).toBeNull();
    expect(typedValue('10parsecs', 'px')).toBeNull();
  });
});

describe('stepping', () => {
  it('starts a keyword from the fallback, a shorthand from its first number', () => {
    expect(stepStart('auto', 320)).toBe(320);
    expect(stepStart('8px 4px', 0)).toBe(8);
  });

  it('moves a percent by one, down to zero', () => {
    expect(stepPlain(50, 1)).toBe(51);
    expect(stepPlain(0, -1)).toBe(0);
  });
});
