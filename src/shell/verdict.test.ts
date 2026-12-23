import { describe, expect, it } from 'vitest';
import type { Finding } from './reloadForCheck.ts';
import { NO_SCREEN_SHOWS_BASE } from './variantOverride.ts';
import { LOST_TO_APP_RELOAD, LOST_TO_RELOAD, LOST_TO_UPDATE, verdictOf } from './verdict.ts';

const wrong: Finding = { frameId: 'a', problem: 'padding-top: wanted 2px, got 1px' };
const hidden: Finding = { ...wrong, hidden: true };
const gone: Finding = { frameId: 'a', problem: 'element not found', missing: true };
const check = (found: Finding[], expected = 1, reloaded: string[] = [], before: Finding[] = found) =>
  verdictOf({ found, expected, reloaded, before });

describe('verdictOf', () => {
  it('verifies when nothing is wrong, or only some values a variant holds are', () => {
    expect(check([])).toEqual({ kind: 'verified' });
    expect(check([hidden], 2)).toEqual({ kind: 'verified' });
  });

  it('holds when every value checked is a variant’s', () => {
    expect(check([hidden])).toEqual({ kind: 'held', reason: NO_SCREEN_SHOWS_BASE, missing: false });
  });

  it('fails with what is wrong, leaving out what a variant holds', () => {
    expect(check([wrong, { ...hidden, problem: 'other' }], 2)).toEqual({ kind: 'failed', problems: [wrong.problem] });
  });

  it('holds an element the reload of the check took away, and fails one already gone before it', () => {
    expect(check([gone], 1, ['a'], [wrong])).toEqual({ kind: 'held', reason: LOST_TO_RELOAD, missing: true });
    expect(check([gone], 1, ['a'], [gone])).toEqual({ kind: 'failed', problems: [gone.problem] });
    expect(check([gone], 1, [], [wrong])).toEqual({ kind: 'failed', problems: [gone.problem] });
    expect(check([gone, wrong], 2, ['a'], [wrong])).toMatchObject({ kind: 'failed' });
  });
});

describe('a reload of the app’s own', () => {
  const gone = { frameId: 'a', problem: 'element not found', missing: true as const };
  const check = (departed: string[]) =>
    verdictOf({ found: [gone], expected: 1, reloaded: [], before: [gone], departed });

  it('holds an edit whose element was on the page as it went', () => {
    expect(check(['a'])).toEqual({ kind: 'held', reason: LOST_TO_APP_RELOAD, missing: true });
  });

  it('fails it where that page did not have the element', () => {
    expect(check([]).kind).toBe('failed');
  });
});

describe('a hot update that closed what the element was in', () => {
  const gone = { frameId: 'a', problem: 'element not found on /', missing: true as const };

  it('leaves the edit waiting', () => {
    expect(verdictOf({ found: [gone], expected: 1, reloaded: [], before: [gone], updated: ['a'] })).toEqual({
      kind: 'held',
      reason: LOST_TO_UPDATE,
      missing: true,
    });
  });
});
