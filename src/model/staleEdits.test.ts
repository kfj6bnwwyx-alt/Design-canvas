import { describe, expect, it } from 'vitest';
import type { Edit } from '../shared/edit.ts';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange } from './edits.ts';
import { holdLabel, isStale, resendPayload, STALE_AFTER, staleIds, waitedFor } from './staleEdits.ts';

const NOW = 10_000_000;
const tracked = () => recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), ctx(), null, 'v1', 'v1');
const edit = (over: Partial<Edit> = {}): Edit =>
  ({
    ...tracked()[0].edit,
    status: 'pending',
    sentAt: NOW - STALE_AFTER,
    ...over,
  }) as Edit;

describe('isStale', () => {
  it('flags a pending edit that has waited the whole time', () => {
    expect(isStale(edit(), NOW, false)).toBe(true);
  });
  it('does not flag one that has waited less', () => {
    expect(isStale(edit({ sentAt: NOW - STALE_AFTER + 1 }), NOW, false)).toBe(false);
  });
  it('waits while a run is going', () => {
    expect(isStale(edit(), NOW, true)).toBe(false);
  });
  it('only flags pending edits with a time', () => {
    expect(isStale(edit({ status: 'applied' }), NOW, false)).toBe(false);
    expect(isStale(edit({ sentAt: undefined }), NOW, false)).toBe(false);
    expect(isStale(undefined, NOW, false)).toBe(false);
  });
});

describe('staleIds', () => {
  it('lists the stale ones by id', () => {
    const fresh = edit({ id: 'b', sentAt: NOW });
    expect([...staleIds({ a: edit({ id: 'a' }), b: fresh }, NOW, false)]).toEqual(['a']);
  });
});

describe('waitedFor', () => {
  it('says minutes, then hours', () => {
    expect(waitedFor(edit(), NOW)).toBe('10 min');
    expect(waitedFor(edit({ sentAt: NOW - 3 * 3_600_000 }), NOW)).toBe('3 h');
  });
});

describe('resendPayload', () => {
  it('sends the board edit when it is still there, named after its version', () => {
    const t = tracked();
    const out = resendPayload(t[0].edit.id, t, {}, () => 'Blue');
    expect(out.map((e) => [e.id, e.variant])).toEqual([[t[0].edit.id, 'Blue']]);
  });
  it('keeps what was turned down alongside it', () => {
    const t = tracked();
    const rejected = [{ variant: 'Original', selector: '.x', changes: t[0].edit.changes }];
    const out = resendPayload(t[0].edit.id, t, { [t[0].edit.id]: { ...t[0].edit, rejected } }, () => undefined);
    expect(out[0].rejected).toEqual(rejected);
  });
  it('sends the one the server holds when the board has none', () => {
    const e = edit({ id: 'z' });
    expect(resendPayload('z', [], { z: e }, () => undefined)).toEqual([e]);
    expect(resendPayload('nope', [], {}, () => undefined)).toEqual([]);
  });
});

describe('an edit someone has', () => {
  const e = edit();
  const hold = (by: 'run' | 'session', until: number) => ({ [e.id]: { by, until } });

  it('is not stale while the hold stands, and is once it lapses', () => {
    expect(staleIds({ [e.id]: e }, NOW, false, hold('session', NOW + 1))).toEqual(new Set());
    expect(staleIds({ [e.id]: e }, NOW, false, hold('session', NOW))).toEqual(new Set([e.id]));
  });

  it('says who has it, naming no session', () => {
    expect(holdLabel({ by: 'run', until: NOW }, 'Claude')).toBe('Being applied by Claude’s run from the board');
    expect(holdLabel({ by: 'session', until: NOW }, 'Claude')).toBe('Being applied by a connected session');
  });
});
