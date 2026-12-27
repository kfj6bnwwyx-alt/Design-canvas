import { describe, expect, it, vi } from 'vitest';
import { putInAddress, stepInHash, withStep } from './stepLink.ts';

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

describe('putInAddress', () => {
  it('replaces the entry, keeping its state', () => {
    const history = { state: { at: 1 }, replaceState: vi.fn() };
    putInAddress(history, 'https://x.test/b/', 'f_a');
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith({ at: 1 }, '', 'https://x.test/b/#step=f_a');
  });

  // Safari refuses more than about 100 of them in 30 seconds.
  it('does without the address where the browser refuses another', () => {
    const history = {
      state: null,
      replaceState: () => {
        throw new DOMException('Too many calls', 'SecurityError');
      },
    };
    expect(() => putInAddress(history, 'https://x.test/b/', 'f_a')).not.toThrow();
  });
});
