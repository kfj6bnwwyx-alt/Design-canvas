import { describe, expect, it } from 'vitest';
import { MAX_SNAPSHOT } from '../shared/snapshots.ts';
import {
  EVERY,
  JITTER,
  MOST_EVERY,
  MOST_WAIT,
  nextEvery,
  pageHash,
  QUIET,
  type SnapshotClock,
  snapshotDue,
  snapshotHtml,
  untilDue,
  withinLimit,
} from './pageSnapshots.ts';

const clock = (c: Partial<SnapshotClock>): SnapshotClock => ({
  dirty: true,
  changedAt: 0,
  dirtySince: 0,
  takenAt: null,
  ...c,
});

describe('untilDue', () => {
  it('is when snapshotDue would first say yes, the page staying as it is', () => {
    const cases: [Partial<SnapshotClock>, number][] = [
      [{ changedAt: 500 }, 300],
      [{ changedAt: 500, takenAt: -50_000 }, 0],
      [{ changedAt: 0, dirtySince: 0, takenAt: -1000 }, 0],
      [{ changedAt: 29_000, dirtySince: 0 }, 1200],
    ];
    for (const [c, jitter] of cases) {
      const wait = untilDue(clock(c), 1000, EVERY, jitter);
      expect(snapshotDue(clock(c), 1000 + wait - 1, false, EVERY, jitter)).toBe(false);
      expect(snapshotDue(clock(c), 1000 + wait, false, EVERY, jitter)).toBe(true);
    }
  });

  it('is never while there is nothing new', () => {
    expect(untilDue(clock({ dirty: false }), 1000)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('snapshotDue', () => {
  it('takes the first once the page has been still a moment', () => {
    expect(snapshotDue(clock({ changedAt: 1000 }), 1000 + QUIET - 1, false)).toBe(false);
    expect(snapshotDue(clock({ changedAt: 1000 }), 1000 + QUIET, false)).toBe(true);
  });

  it('never while the screen is in use, or with nothing new', () => {
    expect(snapshotDue(clock({}), 60_000, true)).toBe(false);
    expect(snapshotDue(clock({ dirty: false }), 60_000, false)).toBe(false);
  });

  it('at most once a minute', () => {
    const c = clock({ takenAt: 100_000, changedAt: 100_500, dirtySince: 100_500 });
    expect(snapshotDue(c, 100_000 + EVERY - 1, false)).toBe(false);
    expect(snapshotDue(c, 100_000 + EVERY, false)).toBe(true);
  });

  it("takes a page that never stops changing, once it's waited long enough", () => {
    const c = clock({ dirtySince: 0, takenAt: null });
    expect(snapshotDue({ ...c, changedAt: MOST_WAIT - 10 }, MOST_WAIT - 1, false)).toBe(false);
    expect(snapshotDue({ ...c, changedAt: MOST_WAIT - 10 }, MOST_WAIT, false)).toBe(true);
  });
});

describe('jitter', () => {
  it("puts each screen's snapshots at a moment of its own, so a board's screens don't all write theirs out at once", () => {
    const c = clock({ changedAt: 1000 });
    expect(snapshotDue(c, 1000 + QUIET, false, EVERY, 1500)).toBe(false);
    expect(snapshotDue(c, 1000 + QUIET + 1500, false, EVERY, 1500)).toBe(true);
    const later = clock({ takenAt: 0, changedAt: 1, dirtySince: 1 });
    expect(snapshotDue(later, EVERY, false, EVERY, 1500)).toBe(false);
    expect(snapshotDue(later, EVERY + 1500, false, EVERY, 1500)).toBe(true);
  });

  it('is short enough that a snapshot still comes soon after the page loads', () => {
    expect(QUIET + JITTER).toBeLessThanOrEqual(6000);
  });
});

describe('snapshot interval', () => {
  it('waits longer between snapshots while each differs from the last, up to ten minutes', () => {
    expect(nextEvery(EVERY, true)).toBe(EVERY * 2);
    expect(nextEvery(EVERY * 8, true)).toBe(MOST_EVERY);
    expect(nextEvery(MOST_EVERY, true)).toBe(MOST_EVERY);
    expect(MOST_EVERY).toBe(10 * 60_000);
  });

  it('goes back to once a minute when one is unchanged', () => {
    expect(nextEvery(MOST_EVERY, false)).toBe(EVERY);
  });

  it('is what snapshotDue goes by', () => {
    const c = clock({ takenAt: 0, changedAt: 1, dirtySince: 1 });
    expect(snapshotDue(c, EVERY, false, EVERY * 2)).toBe(false);
    expect(snapshotDue(c, EVERY * 2, false, EVERY * 2)).toBe(true);
  });
});

describe('pageHash', () => {
  it('tells pages apart without keeping them', () => {
    expect(pageHash('<p>a</p>')).toBe(pageHash('<p>a</p>'));
    expect(pageHash('<p>a</p>')).not.toBe(pageHash('<p>b</p>'));
    expect(pageHash('x'.repeat(100_000)).length).toBeLessThan(40);
  });
});

describe('snapshotHtml', () => {
  it('says why in place of a page too big to keep', () => {
    expect(snapshotHtml({ tooMany: 50_000 })).toContain('50000 elements');
    expect(snapshotHtml({ html: 'x'.repeat(MAX_SNAPSHOT + 1), elements: 10 })).toContain('too many to keep');
    expect(snapshotHtml({ html: '<p>ok</p>', elements: 1 })).toBe('<p>ok</p>');
    expect(snapshotHtml({ html: 'é'.repeat(MAX_SNAPSHOT / 2 + 1), elements: 10 })).toContain('too many to keep');
  });
});

describe('withinLimit', () => {
  it('writes the plain page when the one with fonts and backgrounds is over what is kept', () => {
    const big = { html: 'x'.repeat(MAX_SNAPSHOT + 1), elements: 3 };
    const small = { html: '<p>x</p>', elements: 3 };
    expect(
      withinLimit(
        () => big,
        () => small,
      ),
    ).toBe(small);
    expect(
      withinLimit(
        () => small,
        () => big,
      ),
    ).toBe(small);
    expect(
      withinLimit(
        () => ({ tooMany: 20_000 }),
        () => big,
      ),
    ).toEqual({ tooMany: 20_000 });
  });
});
