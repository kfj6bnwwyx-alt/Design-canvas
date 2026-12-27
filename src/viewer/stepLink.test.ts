import { describe, expect, it } from 'vitest';
import { stepInHash, withStep } from './stepLink.ts';

describe('stepInHash', () => {
  it('reads a step from the address', () => {
    expect(stepInHash('#step=f_tagged')).toBe('f_tagged');
    expect(stepInHash('#a=1&step=f%20b')).toBe('f b');
    expect(stepInHash('#top')).toBeNull();
    expect(stepInHash('#step=')).toBeNull();
    expect(stepInHash('#step=%E0%A4%A')).toBeNull();
    expect(stepInHash(`#step=${'x'.repeat(101)}`)).toBeNull();
    expect(stepInHash(`#step=${'x'.repeat(100)}`)).toBe('x'.repeat(100));
    expect(stepInHash('')).toBeNull();
  });
});

describe('withStep', () => {
  it('puts it in, changes it and takes it out', () => {
    expect(withStep('https://x.test/b/?q=1', 'f_a')).toBe('https://x.test/b/?q=1#step=f_a');
    expect(withStep('https://x.test/b/#step=f_a', 'f_b')).toBe('https://x.test/b/#step=f_b');
    expect(withStep('https://x.test/b/#step=f_a', null)).toBe('https://x.test/b/');
  });

  it('keeps anything else in the hash', () => {
    expect(withStep('https://x.test/b/#a=1&step=f_a', 'f b')).toBe('https://x.test/b/#a=1&step=f%20b');
    expect(withStep('https://x.test/b/#top', null)).toBe('https://x.test/b/#top');
  });
});
