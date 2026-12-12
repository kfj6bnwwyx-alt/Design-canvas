import { describe, expect, it } from 'vitest';
import { loadKeepLive, saveKeepLive } from './keepLive.ts';

function memory() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
}

describe('Keep every screen live', () => {
  it('is off until turned on, and stays as it was left', () => {
    const storage = memory();
    expect(loadKeepLive(storage)).toBe(false);
    saveKeepLive(true, storage);
    expect(loadKeepLive(storage)).toBe(true);
    saveKeepLive(false, storage);
    expect(loadKeepLive(storage)).toBe(false);
  });

  it('is off when storage can’t be read, and saving there does nothing', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadKeepLive(broken)).toBe(false);
    expect(() => saveKeepLive(true, broken)).not.toThrow();
  });
});
