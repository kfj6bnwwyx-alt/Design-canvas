import { expect, it } from 'vitest';
import { ReadBudget } from './readBudget.ts';

it('gives each file a share by its length, and all of them one time', () => {
  let now = 0;
  const budget = new ReadBudget(100, () => now);
  expect(budget.file(1000)).toBe(true);
  expect([budget.spend(50_000), budget.ranOut]).toEqual([true, false]);
  expect([budget.spend(100_000), budget.ranOut]).toEqual([false, true]);
  // It stays out until another file is begun.
  expect(budget.spend(0)).toBe(false);
  expect([budget.file(1000), budget.spend(10)]).toEqual([true, true]);
  now = 101;
  expect([budget.spend(10), budget.file(10), budget.ranOut]).toEqual([false, false, true]);
});
