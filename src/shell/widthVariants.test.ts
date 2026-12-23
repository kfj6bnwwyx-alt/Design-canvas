import { describe, expect, it } from 'vitest';
import { appliesAt, variantPrefix, widthRange } from './widthVariants.ts';

const BP = { sm: 640, md: 768, lg: 1024, xl: 1280 };

describe('widthRange', () => {
  it('reads a breakpoint as a minimum and a max- one as a maximum', () => {
    expect(widthRange('md:', BP)).toEqual({ min: 768, max: Number.POSITIVE_INFINITY });
    expect(widthRange('max-xl:', BP)).toEqual({ min: 0, max: 1280 });
    expect(widthRange('md:max-xl:', BP)).toEqual({ min: 768, max: 1280 });
  });

  it('reads an arbitrary pixel width, and nothing else arbitrary', () => {
    expect(widthRange('min-[900px]:', BP)).toEqual({ min: 900, max: Number.POSITIVE_INFINITY });
    expect(widthRange('max-[700px]:', BP)).toEqual({ min: 0, max: 700 });
    expect(widthRange('min-[40rem]:', BP)).toBeNull();
  });

  it('is null for a prefix that is not only widths, or none', () => {
    expect(widthRange('', BP)).toBeNull();
    expect(widthRange('dark:', BP)).toBeNull();
    expect(widthRange('md:hover:', BP)).toBeNull();
    expect(widthRange('2xl:', BP)).toBeNull();
  });
});

describe('appliesAt', () => {
  it('includes the minimum and excludes the maximum', () => {
    const range = { min: 768, max: 1280 };
    expect(appliesAt(range, 768)).toBe(true);
    expect(appliesAt(range, 1279)).toBe(true);
    expect(appliesAt(range, 1280)).toBe(false);
    expect(appliesAt(range, 767)).toBe(false);
  });
});

describe('variantPrefix', () => {
  it('cuts at the last : outside brackets', () => {
    expect(variantPrefix('dark:md:p-6')).toBe('dark:md:');
    expect(variantPrefix('[&:hover]:p-2')).toBe('[&:hover]:');
    expect(variantPrefix('dark:bg-[url(a:b)]')).toBe('dark:');
    expect(variantPrefix('p-2')).toBe('');
  });
});
