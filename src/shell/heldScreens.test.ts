import { describe, expect, it, vi } from 'vitest';
import { heldScreensStore } from './heldScreens.ts';

describe('heldScreensStore', () => {
  it('keeps a yes or no per screen, and tells listeners only of a change', () => {
    const store = heldScreensStore();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.set('f_1', true);
    store.set('f_1', true);
    expect(store.isHeld('f_1')).toBe(true);
    expect(store.isHeld('f_2')).toBe(false);
    expect(listener).toHaveBeenCalledOnce();
    store.set('f_1', false);
    expect(store.isHeld('f_1')).toBe(false);
    stop();
    store.set('f_1', true);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
