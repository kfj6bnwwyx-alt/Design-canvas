import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadDirect, saveDirect } from './directSetting.ts';

afterEach(() => vi.unstubAllGlobals());

function storage(kept: Record<string, string> = {}) {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void Object.assign(kept, { [k]: v }),
    removeItem: (k: string) => void delete kept[k],
  });
  return kept;
}

describe('the switch for direct swaps', () => {
  it('is off until turned on, for one project', () => {
    const kept = storage();
    expect(loadDirect('a')).toBe(false);
    saveDirect('a', true);
    expect(kept).toEqual({ 'canvas:direct:a': 'on' });
    expect(loadDirect('a')).toBe(true);
    expect(loadDirect('b')).toBe(false);
    saveDirect('a', false);
    expect(loadDirect('a')).toBe(false);
  });

  it('is off for anything else kept there, and with no storage', () => {
    storage({ 'canvas:direct:a': 'true' });
    expect(loadDirect('a')).toBe(false);
    vi.stubGlobal('localStorage', undefined);
    expect(loadDirect('a')).toBe(false);
    expect(() => saveDirect('a', true)).not.toThrow();
  });
});
