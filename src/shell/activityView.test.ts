import { describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../shared/activity.ts';
import {
  type ActivityPrefs,
  cleared,
  emptySays,
  FRESH_PREFS,
  markSeen,
  newestAt,
  parsePrefs,
  shownEarlier,
  unseenCount,
  visibleEvents,
} from './activityView.ts';

const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 12, 0, s)).toISOString();
const event = (s: number): ActivityEvent => ({
  at: at(s),
  who: { kind: 'person', name: 'A' },
  event: 'sent',
  page: '/',
  selector: 'h1',
  text: '',
  changes: '',
});
const events = [event(1), event(2), event(3)];
const prefs = (over: Partial<ActivityPrefs>): ActivityPrefs => ({ ...FRESH_PREFS, ...over });

describe('parsePrefs', () => {
  it('reads only what is well formed', () => {
    expect(parsePrefs(null)).toEqual(FRESH_PREFS);
    expect(parsePrefs({ seenAt: 'soon', clearedAt: 5 })).toEqual(FRESH_PREFS);
    expect(parsePrefs({ seenAt: at(1), clearedAt: at(2) })).toStrictEqual({ seenAt: at(1), clearedAt: at(2) });
  });
  it('ignores whether it was open, which was saved once', () => {
    expect(parsePrefs({ open: true, seenAt: at(1), clearedAt: null })).toStrictEqual({
      seenAt: at(1),
      clearedAt: null,
    });
  });
});

describe('unseenCount', () => {
  it('counts the events after the seen time', () => {
    expect(unseenCount(events, prefs({ seenAt: at(1) }))).toBe(2);
    expect(unseenCount(events, prefs({ seenAt: at(3) }))).toBe(0);
  });
  it('is nothing before anything was looked at, so an old log is not "new"', () => {
    expect(unseenCount(events, FRESH_PREFS)).toBe(0);
  });
  it('leaves out what was cleared', () => {
    expect(unseenCount(events, prefs({ seenAt: at(0), clearedAt: at(2) }))).toBe(1);
  });
});

describe('visibleEvents', () => {
  it('hides events at or before the cleared time', () => {
    expect(visibleEvents(events, at(2))).toEqual([events[2]]);
    expect(visibleEvents(events, null)).toEqual(events);
  });
});

describe('markSeen', () => {
  it('moves the seen time to the newest event, never back', () => {
    expect(markSeen(prefs({ seenAt: at(1) }), events, at(9)).seenAt).toBe(at(3));
    expect(markSeen(prefs({ seenAt: at(5) }), events, at(9)).seenAt).toBe(at(5));
  });
  it('starts at now with no events and no history', () => {
    expect(markSeen(FRESH_PREFS, [], at(9)).seenAt).toBe(at(9));
  });
  it('returns the same object when nothing changed', () => {
    const p = prefs({ seenAt: at(3) });
    expect(markSeen(p, events, at(9))).toBe(p);
  });
});

describe('cleared and shownEarlier', () => {
  it('hides everything so far and zeroes the count', () => {
    const p = cleared(prefs({ seenAt: at(0) }), events, at(2));
    expect(p.clearedAt).toBe(at(3));
    expect(visibleEvents(events, p.clearedAt)).toEqual([]);
    expect(unseenCount(events, p)).toBe(0);
  });
  it('shows later events again, and the earlier ones come back', () => {
    const p = cleared(FRESH_PREFS, events, at(9));
    const more = [...events, event(20)];
    expect(visibleEvents(more, p.clearedAt)).toEqual([event(20)]);
    expect(visibleEvents(more, shownEarlier(p).clearedAt)).toEqual(more);
  });
});

describe('newestAt', () => {
  it('is the latest time', () => {
    expect(newestAt([events[1], events[2], events[0]])).toBe(at(3));
    expect(newestAt([])).toBeNull();
  });
});

describe('emptySays', () => {
  it('an empty list says why it is empty', () => {
    expect(emptySays(false, false)).toBe('Nothing yet: sending an edit starts the log.');
    expect(emptySays(false, true)).toBe('Nothing since you cleared it.');
    expect(emptySays(true, false)).toBe('Nothing on this page yet.');
    expect(emptySays(true, true)).toBe('Nothing on this page since you cleared it.');
  });
});
