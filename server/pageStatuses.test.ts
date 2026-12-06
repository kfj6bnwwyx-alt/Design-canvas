import { describe, expect, it } from 'vitest';
import { PageStatuses } from './pageStatuses.ts';

describe('PageStatuses', () => {
  it('remembers the status each page was last served with, by path and query, not hash', () => {
    const pages = new PageStatuses();
    expect(pages.of('/shop')).toBeNull();
    pages.record('/shop?tab=2#x', 500);
    pages.record('/shop', 200);
    expect(pages.of('/shop?tab=2')).toBe(500);
    pages.record('/shop?tab=2', 200);
    expect(pages.of('/shop?tab=2#top')).toBe(200);
    expect(pages.of('/shop')).toBe(200);
  });

  it('keeps only so many, forgetting the page served longest ago', () => {
    const pages = new PageStatuses(2);
    pages.record('/a', 500);
    pages.record('/b', 500);
    pages.record('/a', 404);
    pages.record('/c', 500);
    expect([pages.of('/a'), pages.of('/b'), pages.of('/c')]).toEqual([404, null, 500]);
  });
});
