import { describe, expect, it, vi } from 'vitest';
import { snapDrawn } from '../model/drawnSize.ts';
import { screenDrawStore } from './screenDraw.ts';

const drag = (w: number, h: number) => snapDrawn({ x: 0, y: 0 }, { x: w, y: h }, 1);

describe('screenDrawStore', () => {
  it('shows nothing for a press that hasn’t been dragged far enough to mean a screen', () => {
    const store = screenDrawStore();
    store.begin(() => {});
    store.change(drag(5, 5), null);
    expect(store.pending()).toBeNull();
    store.release();
    expect(store.pending()).toBeNull();
  });

  it('keeps the rectangle drawn, then the one chosen, until it’s cleared', () => {
    const store = screenDrawStore();
    const told = vi.fn();
    store.subscribe(told);
    store.begin(() => {});
    store.change(drag(400, 400), null);
    expect(store.pending()).toMatchObject({ phase: 'drawing', why: null });
    store.release();
    expect(store.pending()).toMatchObject({ phase: 'chosen', drawn: { device: 'Mobile', height: 400 } });
    store.clear();
    expect(store.pending()).toBeNull();
    expect(told).toHaveBeenCalledTimes(3);
  });

  it('chooses nothing when let go over something', () => {
    const store = screenDrawStore();
    store.begin(() => {});
    store.change(drag(400, 400), 'Over Checkout');
    expect(store.pending()).toMatchObject({ why: 'Over Checkout' });
    store.release();
    expect(store.pending()).toBeNull();
  });

  it('takes a rectangle that was never dragged, with the point its size is chosen from, and why it can’t go', () => {
    const store = screenDrawStore();
    const drawn = { box: { x: 5, y: 6, width: 390, height: 844 }, device: 'Mobile' };
    store.choose(drawn, { x: 5, y: 6 }, 'Over Laptop');
    expect(store.pending()).toEqual({ phase: 'chosen', drawn, anchor: { x: 5, y: 6 }, why: 'Over Laptop' });
    expect(store.cancel()).toBe(true);
    expect(store.pending()).toBeNull();
  });

  it('cancels a drag, which stops following the pointer, and a choice; with nothing pending there is nothing to cancel', () => {
    const store = screenDrawStore();
    expect(store.cancel()).toBe(false);
    const stop = vi.fn();
    store.begin(stop);
    expect(store.cancel()).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
    store.begin(stop);
    store.change(drag(400, 400), null);
    store.release();
    expect(store.cancel()).toBe(true);
    // The pointer is already up: nothing left to stop.
    expect(stop).toHaveBeenCalledOnce();
    expect(store.cancel()).toBe(false);
  });
});
