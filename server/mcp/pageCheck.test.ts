import { describe, expect, it } from 'vitest';
import { whyPageMissing } from './pageCheck.ts';

const serves =
  (...pages: string[]) =>
  async (page: string) =>
    pages.includes(page);

describe('whyPageMissing', () => {
  it('has nothing to say about a page that is there', async () => {
    expect(await whyPageMissing('/orders', serves('/orders'))).toBeNull();
  });

  it('points to the same path with or without its slash', async () => {
    expect(await whyPageMissing('/orders', serves('/orders/'))).toContain('it does serve /orders/.');
    expect(await whyPageMissing('/orders/', serves('/orders'))).toContain('it does serve /orders.');
    expect(await whyPageMissing('/a?x=1', serves('/a/?x=1'))).toContain('/a/?x=1');
  });

  it('says what to do when there is no such page', async () => {
    const why = await whyPageMissing('/nope', serves());
    expect(why).toContain('draft_screen');
    expect(why).toContain('allow_missing');
  });

  it('has no other root to suggest', async () => {
    expect(await whyPageMissing('/', serves())).toContain("doesn't serve /,");
  });
});
