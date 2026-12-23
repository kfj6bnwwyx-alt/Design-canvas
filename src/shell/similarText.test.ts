import { expect, it } from 'vitest';
import { countText, countTitle, totalText, waitingText } from './similarText.ts';

const sums = { total: 4, screens: 2, atLeast: false, waiting: 0 };
const row = { frameId: 'a', state: 'counted' as const, count: 3, capped: false };

it('says the total, how many screens, and when there may be more', () => {
  expect(totalText(sums)).toBe('4 on 2 screens');
  expect(totalText({ ...sums, screens: 1, atLeast: true })).toBe('4+ on 1 screen');
  expect(totalText({ ...sums, total: 0, screens: 0 })).toBe('None');
});

it('says how many screens are still to come, and nothing when none are', () => {
  expect(waitingText({ ...sums, waiting: 3 })).toBe('Still counting 3 screens…');
  expect(waitingText(sums)).toBeNull();
});

it('marks a row still counting, not counted or stopped at the most', () => {
  expect(countText(row)).toBe('3');
  expect(countText({ ...row, state: 'counting', count: 1 })).toBe('…');
  expect(countText({ ...row, state: 'unknown', count: null })).toBe('?');
  expect(countText({ ...row, capped: true })).toBe('3+');
  expect(countTitle(row)).toBeUndefined();
});
