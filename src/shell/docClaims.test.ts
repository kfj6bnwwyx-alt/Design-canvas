import { describe, expect, it, vi } from 'vitest';
import { claimPlacements, wonIds } from './docClaims.ts';

const reply = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe('claiming cards to place', () => {
  const asked = [
    { slug: 'a', about: [], id: 'r1' },
    { slug: 'b', about: [], id: 'r2' },
    { slug: 'c', about: [] },
  ];

  it('places the ones it won, and any that has no id to claim', async () => {
    const post = reply({ won: ['r2'] });
    expect((await claimPlacements(asked, post)).map((p) => p.slug)).toEqual(['b', 'c']);
    expect(post).toHaveBeenCalledWith(
      '/__canvas/api/doc-cards/claim',
      expect.objectContaining({ body: '{"ids":["r1","r2"]}' }),
    );
  });

  it('asks nothing when there is nothing to claim', async () => {
    const post = reply({});
    expect(await claimPlacements([asked[2]], post)).toEqual([asked[2]]);
    expect(post).not.toHaveBeenCalled();
  });

  it('places none of the claimed when the server cannot say', async () => {
    expect((await claimPlacements(asked, reply({}, false))).map((p) => p.slug)).toEqual(['c']);
    const down = vi.fn(async () => {
      throw new Error('down');
    });
    expect((await claimPlacements(asked, down)).map((p) => p.slug)).toEqual(['c']);
    expect(wonIds('x').size).toBe(0);
  });
});
