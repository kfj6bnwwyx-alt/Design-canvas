import { describe, expect, it } from 'vitest';
import { pageToLoad } from './pagePath.ts';

describe('pageToLoad', () => {
  it("won't load a page with a query or hash for a run, since an address can carry what it read", () => {
    expect(pageToLoad(true).safeParse('/checkout').success).toBe(true);
    expect(pageToLoad(true).safeParse('/?d=secret').success).toBe(false);
    expect(pageToLoad(true).safeParse('/#secret').success).toBe(false);
  });

  it('leaves a session someone connected themselves alone', () => {
    expect(pageToLoad(false).safeParse('/search?q=shoes').success).toBe(true);
  });

  it('still refuses what leaves the app, for anyone', () => {
    expect(pageToLoad(false).safeParse('//evil.example/').success).toBe(false);
  });
});
