import { expect, it } from 'vitest';
import type { Candidate } from './resting.ts';
import { screensToRefresh } from './restingRefresh.ts';

const rested = (id: string): Candidate => ({
  id,
  resting: true,
  using: false,
  lastUsed: 0,
  needsPage: false,
  atStart: true,
  snapshotAt: 100,
  loadedAt: 50,
  inView: true,
});

const calm = { moving: () => false, visible: () => true };

it('wakes the screens with old snapshots once the code has changed and the board is calm', () => {
  expect(screensToRefresh([rested('a')], 200, calm)).toEqual(['a']);
});

it('waits while someone drags or pans, and in a tab nobody sees', () => {
  expect(screensToRefresh([rested('a')], 200, { ...calm, moving: () => true })).toEqual([]);
  expect(screensToRefresh([rested('a')], 200, { ...calm, visible: () => false })).toEqual([]);
});

it('does nothing before the code changes', () => {
  expect(screensToRefresh([rested('a')], null, calm)).toEqual([]);
});
