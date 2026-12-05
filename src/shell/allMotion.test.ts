import { describe, expect, it } from 'vitest';
import { loadAllMotion, saveAllMotion } from './allMotion.ts';

function memory() {
  const items = new Map<string, string>();
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
}

describe('Motion in every screen', () => {
  it('is off until turned on, and stays as it was left', () => {
    const storage = memory();
    expect(loadAllMotion(storage)).toBe(false);
    saveAllMotion(true, storage);
    expect(loadAllMotion(storage)).toBe(true);
    saveAllMotion(false, storage);
    expect(loadAllMotion(storage)).toBe(false);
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
    expect(loadAllMotion(broken)).toBe(false);
    expect(() => saveAllMotion(true, broken)).not.toThrow();
  });
});
