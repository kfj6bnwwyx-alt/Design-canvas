import { expect, it } from 'vitest';
import { cornersOf, type Four, joinCorners } from './corners.ts';

it.each([
  ['8px', ['8px', '8px', '8px', '8px']],
  ['8px 4px', ['8px', '4px', '8px', '4px']],
  ['8px 4px 2px', ['8px', '4px', '2px', '4px']],
  ['var(--a) calc(1px + 2px) 0 50%', ['var(--a)', 'calc(1px + 2px)', '0', '50%']],
])('%s is four corners', (value, four) => {
  expect(cornersOf(value)).toEqual(four);
});

it.each(['20px / 10px', '', '1px 2px 3px 4px 5px'])('%j has no four corners', (value) => {
  expect(cornersOf(value)).toBeNull();
});

it.each(['8px', '8px 4px', '8px 4px 2px', '1px 2px 3px 4px'])('%s is written back as short as it was', (value) => {
  expect(joinCorners(cornersOf(value) as Four)).toBe(value);
});
