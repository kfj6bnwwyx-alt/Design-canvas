import { describe, expect, it } from 'vitest';
import { MAX_SNAPSHOT } from '../shared/snapshots.ts';
import {
  EVERY,
  MOST_EVERY,
  MOST_WAIT,
  nextEvery,
  pageHash,
  QUIET,
  type SnapshotClock,
  snapshotDue,
  snapshotHtml,
} from './pageSnapshots.ts';

const clock = (c: Partial<SnapshotClock>): SnapshotClock => ({
  dirty: true,
  changedAt: 0,
  dirtySince: 0,
  takenAt: null,
  ...c,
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
  });
});
