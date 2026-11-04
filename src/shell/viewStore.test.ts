import { describe, expect, it, vi } from 'vitest';
import { ViewStore } from './viewStore.ts';

const start = { x: 0, y: 0, z: 1 };

describe('ViewStore', () => {
  it('takes a view or a change to one, and tells who is listening', () => {
    const store = new ViewStore(start);
    const heard = vi.fn();
    store.subscribe(heard);
    store.set({ x: 1, y: 0, z: 1 });
    store.set((v) => ({ ...v, y: 2 }));
    expect(store.get()).toEqual({ x: 1, y: 2, z: 1 });
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('says nothing when nothing changed', () => {
    const store = new ViewStore(start);
    const heard = vi.fn();
    store.subscribe(heard);
    store.set((v) => v);
    expect(heard).not.toHaveBeenCalled();
  });

  it('stops telling those who left', () => {
    const store = new ViewStore(start);
    const heard = vi.fn();
    store.subscribe(heard)();
    store.set({ x: 1, y: 1, z: 1 });
    expect(heard).not.toHaveBeenCalled();
  });
});
