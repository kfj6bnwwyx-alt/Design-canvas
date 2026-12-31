import { expect, it } from 'vitest';
import { Meter, TookTooLong } from '../readBudget.ts';
import { SourceLists, wantedOf } from './candidates.ts';

it('stops what goes on past its time, until it is started again', () => {
  let now = 0;
  const meter = new Meter(10, () => now);
  now = 10;
  meter.step();
  now = 11;
  expect(meter.step).toThrow(TookTooLong);
  meter.start();
  meter.step();
});

it('is asked at each place of a file', () => {
  const wanted = wantedOf({ classes: 'a b', html: '<p class="a b">', text: '' }, ['a', 'b']);
  let steps = 0;
  const lists = new SourceLists('<p class="a b">cn(\'a b\')', () => void steps++);
  lists.candidates(wanted);
  const once = steps;
  expect(once).toBeGreaterThan(0);
  const many = new SourceLists('<p class="a b">cn(\'a b\')'.repeat(10), () => void steps++);
  many.candidates(wanted);
  expect(steps - once).toBeGreaterThanOrEqual(once * 10);
});
