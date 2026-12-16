import { describe, expect, it } from 'vitest';
import {
  type Candidate,
  mayRest,
  mustWake,
  planRefresh,
  planResting,
  REFRESH_AT_ONCE,
  REST_AFTER,
  REST_AFTER_IN_VIEW,
  snapshotStands,
} from './resting.ts';

const NOW = 10_000_000;
const IDLE = NOW - 10 * 60_000;

function screen(id: string, over: Partial<Candidate> = {}): Candidate {
  return {
    id,
    resting: false,
    using: false,
    lastUsed: IDLE,
    needsPage: false,
    atStart: true,
    snapshotAt: NOW - 60_000,
    loadedAt: NOW - 120_000,
    inView: false,
    ...over,
  };
}

const board = (n: number, over: (i: number) => Partial<Candidate> = () => ({})) =>
  Array.from({ length: n }, (_, i) => screen(`f${i}`, { lastUsed: IDLE - i * 1000, ...over(i) }));

describe('whether a snapshot stands for a page', () => {
  it('needs one taken after the page loaded', () => {
    expect(snapshotStands({ snapshotAt: 5000, loadedAt: 4000 }, 6000)).toBe(true);
    expect(snapshotStands({ snapshotAt: 3000, loadedAt: 4000 }, 6000)).toBe(false);
  });
  it('needs a snapshot and a load it is of', () => {
    expect(snapshotStands({ snapshotAt: null, loadedAt: 1 }, 2)).toBe(false);
    expect(snapshotStands({ snapshotAt: 1, loadedAt: null }, 2)).toBe(false);
  });
  it('is no longer good a day later', () => {
    expect(snapshotStands({ snapshotAt: 1000, loadedAt: 0 }, 1000 + 24 * 3600_000)).toBe(true);
    expect(snapshotStands({ snapshotAt: 1000, loadedAt: 0 }, 1001 + 24 * 3600_000)).toBe(false);
  });
});

describe('whether one screen may rest', () => {
  it('may when idle, at its start, with a good snapshot', () => {
    expect(mayRest(screen('a'), NOW)).toBe(true);
  });
  it('may not while in use', () => {
    expect(mayRest(screen('a', { using: true }), NOW)).toBe(false);
  });
  it('may not before it has been out of use a while, out of view', () => {
    expect(mayRest(screen('a', { lastUsed: NOW - REST_AFTER + 1 }), NOW)).toBe(false);
    expect(mayRest(screen('a', { lastUsed: NOW - REST_AFTER }), NOW)).toBe(true);
  });
  it('waits longer in view', () => {
    const c = screen('a', { inView: true, lastUsed: NOW - REST_AFTER });
    expect(mayRest(c, NOW)).toBe(false);
    expect(mayRest({ ...c, lastUsed: NOW - REST_AFTER_IN_VIEW }, NOW)).toBe(true);
  });
  it('may not when its page needs to be live', () => {
    expect(mayRest(screen('a', { needsPage: true }), NOW)).toBe(false);
  });
  it('may not when its page was changed since it loaded', () => {
    expect(mayRest(screen('a', { atStart: false }), NOW)).toBe(false);
  });
  it('may not without a snapshot that stands', () => {
    expect(mayRest(screen('a', { snapshotAt: null }), NOW)).toBe(false);
    expect(mayRest(screen('a', { snapshotAt: NOW - 200_000 }), NOW)).toBe(false);
  });
  it('takes the times it is given', () => {
    const c = screen('a', { lastUsed: NOW - 1000 });
    expect(mayRest(c, NOW)).toBe(false);
    expect(mayRest(c, NOW, { restAfter: 500 })).toBe(true);
  });
});

describe('which screens rest', () => {
  it('none on a board with no more than the live limit', () => {
    expect(planResting(board(6), NOW).rest).toEqual([]);
    expect(planResting(board(3), NOW, { keepLive: 3 }).rest).toEqual([]);
  });

  it('those beyond the most recently used six', () => {
    expect(planResting(board(9), NOW).rest.sort()).toEqual(['f6', 'f7', 'f8']);
  });

  it('keeps the screens used last live, whatever their order on the board', () => {
    const cands = board(8, (i) => ({ lastUsed: i < 2 ? IDLE - 50_000 : IDLE + i }));
    expect(planResting(cands, NOW).rest.sort()).toEqual(['f0', 'f1']);
  });

  it('puts those out of view to rest first, then the longest unused', () => {
    const cands = board(9, (i) => ({ inView: i === 6, lastUsed: NOW - 200_000 - i }));
    // f6 is in view and the others out of it: the others go first, the longest unused of them first.
    expect(planResting(cands, NOW).rest).toEqual(['f8', 'f7', 'f6']);
  });

  it('leaves a screen in use alone, and takes the next one instead of it', () => {
    const cands = board(8, (i) => ({ using: i === 7 }));
    expect(planResting(cands, NOW).rest).toEqual(['f6']);
  });

  it('does not count a screen already resting as one to rest', () => {
    const cands = board(9, (i) => ({ resting: i === 8 }));
    expect(planResting(cands, NOW).rest.sort()).toEqual(['f6', 'f7']);
  });

  it('breaks a tie in use by what is in view, then the board’s order', () => {
    const cands = board(8, (i) => ({ lastUsed: IDLE, inView: i === 7 }));
    expect(planResting(cands, NOW).rest.sort()).toEqual(['f5', 'f6']);
  });
});

describe('which resting screens come back', () => {
  it('those in use', () => {
    const cands = board(8, (i) => ({ resting: i >= 6, using: i === 7 }));
    expect(planResting(cands, NOW).wake).toEqual(['f7']);
  });
  it('those whose page needs to be live, or that stand no more', () => {
    const cands = [
      screen('a', { resting: true, needsPage: true }),
      screen('b', { resting: true, snapshotAt: null }),
      screen('c', { resting: true, atStart: false }),
      screen('d', { resting: true }),
    ];
    expect(planResting(cands, NOW, { keepLive: 0 }).wake).toEqual(['a', 'b', 'c']);
    expect(mustWake(cands[3] as Candidate, NOW)).toBe(false);
  });
  it('never a live screen', () => {
    expect(
      planResting(
        board(8, () => ({ using: true })),
        NOW,
      ).wake,
    ).toEqual([]);
  });
});

describe('which resting screens take a new snapshot', () => {
  const rested = (id: string, over: Partial<Candidate> = {}) => screen(id, { resting: true, ...over });

  it('is none until the code has changed under a live screen', () => {
    expect(planRefresh([rested('a')], null)).toEqual([]);
  });

  it('is the resting screens whose snapshot is older than the change, in view first, then the oldest', () => {
    const cands = [
      rested('old-out', { snapshotAt: NOW - 500 }),
      rested('new', { snapshotAt: NOW + 10 }),
      rested('in', { snapshotAt: NOW - 100, inView: true }),
      rested('oldest-in', { snapshotAt: NOW - 900, inView: true }),
    ];
    expect(planRefresh(cands, NOW, 4)).toEqual(['oldest-in', 'in', 'old-out']);
  });

  it('wakes no more than two at once, counting those already loading', () => {
    const many = Array.from({ length: 5 }, (_, i) => rested(`r${i}`, { snapshotAt: NOW - 100 - i }));
    expect(planRefresh(many, NOW)).toHaveLength(REFRESH_AT_ONCE);
    const loading = [rested('w', { waking: true }), ...many];
    expect(planRefresh(loading, NOW)).toHaveLength(REFRESH_AT_ONCE - 1);
    expect(planRefresh([rested('w1', { waking: true }), rested('w2', { waking: true }), ...many], NOW)).toEqual([]);
  });

  it('wakes a screen whose own page changed in another screen of the board, with no change of code anywhere', () => {
    const cands = [
      rested('same-page', { snapshotAt: NOW - 100, staleSince: NOW }),
      rested('other-page', { snapshotAt: NOW - 100 }),
      rested('already-new', { snapshotAt: NOW + 5, staleSince: NOW }),
    ];
    expect(planRefresh(cands, null)).toEqual(['same-page']);
  });

  it('leaves alone a live screen, one being used and one with no snapshot', () => {
    const cands = [
      screen('live', { snapshotAt: NOW - 5 }),
      rested('used', { using: true, snapshotAt: NOW - 5 }),
      rested('none', { snapshotAt: null }),
    ];
    expect(planRefresh(cands, NOW)).toEqual([]);
  });
});
