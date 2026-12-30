import { describe, expect, it } from 'vitest';
import { loadBar, saveBar } from './barSetting.ts';

const holding = (value: string | null) => ({ getItem: () => value });
const refusing = () => {
  throw new Error('denied');
};

describe('the bar setting', () => {
  it('is on until it has been turned off', () => {
    expect(loadBar(holding(null))).toBe(true);
    expect(loadBar(holding('on'))).toBe(true);
    expect(loadBar(holding('off'))).toBe(false);
  });

  it('is on where storage holds something else, or refuses', () => {
    expect(loadBar(holding('{"a":1}'))).toBe(true);
    expect(loadBar({ getItem: refusing })).toBe(true);
    // No storage at all, as where reading `localStorage` itself throws.
    expect(loadBar()).toBe(true);
  });

  it('is saved, and a refusal is let be', () => {
    const saved: string[] = [];
    const storage = { setItem: (key: string, value: string) => saved.push(`${key}=${value}`) };
    saveBar(false, storage);
    saveBar(true, storage);
    expect(saved).toEqual(['canvas:element-bar=off', 'canvas:element-bar=on']);
    expect(() => saveBar(false, { setItem: refusing })).not.toThrow();
    expect(() => saveBar(false)).not.toThrow();
  });
});
