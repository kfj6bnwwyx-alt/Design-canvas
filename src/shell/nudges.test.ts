import { describe, expect, it, vi } from 'vitest';
import { nudgeStyle, nudgesStore } from './nudges.ts';

describe('nudgeStyle', () => {
  it('makes a window taller than its screen without showing the extra', () => {
    expect(nudgeStyle(128)).toEqual({ height: 'calc(100% + 128px)', clipPath: 'inset(0 0 128px 0)' });
  });

  it('leaves a window alone when there is nothing to add', () => {
    expect(nudgeStyle(0)).toBeUndefined();
  });
});

describe('nudgesStore', () => {
  it('says how much taller each screen is asked to be, and tells only when that changes', () => {
    const store = nudgesStore();
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.get('a')).toBe(0);
    store.set('a', 128);
    store.set('a', 128);
    expect(store.get('a')).toBe(128);
    expect(store.get('b')).toBe(0);
    store.set('a', 0);
    expect(store.get('a')).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
