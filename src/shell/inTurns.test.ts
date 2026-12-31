import { expect, it } from 'vitest';
import { inTurns } from './inTurns.ts';

it('does so many at once and no more, and answers in order', async () => {
  let [now, most] = [0, 0];
  const got = await inTurns([3, 1, 2, 0], 2, async (n) => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, n));
    now--;
    return n * 10;
  });
  expect(got).toEqual([30, 10, 20, 0]);
  expect(most).toBe(2);
  expect(await inTurns([], 2, async (n) => n)).toEqual([]);
});
