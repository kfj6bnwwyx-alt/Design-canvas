import { expect, it } from 'vitest';
import type { Candidate } from './resting.ts';
import { screensToCount } from './similarWaking.ts';

const rested = (id: string, extra: Partial<Candidate> = {}): Candidate => ({
  id,
  resting: true,
  using: false,
  lastUsed: 0,
  needsPage: false,
  atStart: true,
  snapshotAt: 100,
  loadedAt: 50,
  inView: false,
  ...extra,
});
const calm = { moving: () => false, visible: () => true, appUp: () => true };
const counts = (held: string[] = [], done: string[] = []) => ({
  wants: (id: string) => !held.includes(id) && !done.includes(id),
  holds: (id: string) => held.includes(id),
});

it('wakes two at a time, those in view first', () => {
  const cands = [rested('a'), rested('b', { inView: true }), rested('c', { inView: true })];
  expect(screensToCount(cands, counts(), calm)).toEqual(['b', 'c']);
  expect(screensToCount(cands.slice(0, 2), counts(), calm)).toEqual(['b', 'a']);
});

it('keeps the place of one whose page is there but has not said its count, and of any other loading', () => {
  const cands = [rested('a', { resting: false }), rested('b'), rested('c')];
  expect(screensToCount(cands, counts(['a']), calm)).toEqual(['b']);
  expect(screensToCount([rested('w', { waking: true }), ...cands], counts(['a']), calm)).toEqual([]);
});

it('leaves live screens and those already counted alone', () => {
  expect(screensToCount([rested('a', { resting: false }), rested('b')], counts([], ['b']), calm)).toEqual([]);
});

it('waits while the board is moved, in a tab nobody sees and with the app down', () => {
  for (const not of [{ moving: () => true }, { visible: () => false }, { appUp: () => false }])
    expect(screensToCount([rested('a')], counts(), { ...calm, ...not })).toEqual([]);
});
