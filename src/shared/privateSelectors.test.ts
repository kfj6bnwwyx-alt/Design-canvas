import { describe, expect, it } from 'vitest';
import {
  coversPrivate,
  isPrivateSelector,
  MAX_PRIVATE_SELECTOR,
  MAX_PRIVATE_SELECTORS,
  parsePrivateSelectors,
  parsePrivateSetting,
} from './privateSelectors.ts';

describe('the selectors a project leaves out', () => {
  it('reads the file, each selector once', () => {
    const text = JSON.stringify({ selectors: ['.name', ' #balance > b ', '[data-x="a,b"]', '.md\\:p-4', '.name'] });
    expect(parsePrivateSetting(text)).toEqual({
      selectors: ['.name', '#balance > b', '[data-x="a,b"]', '.md\\:p-4'],
      problem: null,
    });
    expect(parsePrivateSetting(null)).toEqual({ selectors: [], problem: null });
  });

  it('is a problem, not an empty setting, when it can’t be read whole', () => {
    for (const text of ['', '{', '[]', '{}', '{"selectors":".name"}', '{"selectors":[".a",7]}', '{"selectors":[""]}']) {
      const { selectors, problem } = parsePrivateSetting(text);
      expect(selectors, text).toEqual([]);
      expect(problem, text).toMatch(/private\.json.*no last-seen pages are kept/);
    }
    expect(parsePrivateSetting('{"selectors":[".a{"]}').problem).toContain('.a{');
  });

  it('bounds how many and how long, and refuses what would reach into the next', () => {
    const many = Array.from({ length: MAX_PRIVATE_SELECTORS + 1 }, (_, i) => `.a${i}`);
    expect(parsePrivateSetting(JSON.stringify({ selectors: many })).problem).toContain('more than 50');
    expect(parsePrivateSelectors(many)).toBeNull();
    expect(parsePrivateSelectors(many.slice(1))).toHaveLength(MAX_PRIVATE_SELECTORS);
    expect(isPrivateSelector(`.${'a'.repeat(MAX_PRIVATE_SELECTOR)}`)).toBe(false);
    for (const bad of [':is(.a', '[a="b', '.a\\', '.a /* x', '.a{}', '</style>', '.a\n.b'])
      expect(isPrivateSelector(bad), bad).toBe(false);
  });

  it('says whether a page was written out leaving out all that is wanted now', () => {
    expect(coversPrivate(undefined, [])).toBe(true);
    expect(coversPrivate(['.a', '.b'], ['.b'])).toBe(true);
    expect(coversPrivate(['.a'], ['.a', '.b'])).toBe(false);
    expect(coversPrivate(undefined, ['.a'])).toBe(false);
  });
});
