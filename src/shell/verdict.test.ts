import { describe, expect, it } from 'vitest';
import type { Finding } from '../model/reloadForCheck.ts';
import { NO_SCREEN_SHOWS_BASE } from './variantOverride.ts';
import { LOST_TO_APP_RELOAD, LOST_TO_RELOAD, LOST_TO_UPDATE, NO_SIBLING_SHOWS, verdictOf } from './verdict.ts';
import type { Check } from './verify.ts';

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

describe('the other addresses of its route', () => {
  const prop = 'padding-top' as const;
  const own: Check = { frameId: 'a', expected: { [prop]: '2px' } };
  const other: Check = { frameId: 'b', expected: { [prop]: '2px' }, sibling: '/orders/2' };
  const alone: Check = { ...other, alone: [prop] };
  const third: Check = { ...alone, frameId: 'c', sibling: '/orders/3' };
  const differs = (c: Check): Finding => ({
    frameId: c.frameId,
    problem: 'differs',
    prop,
    got: '1px',
    ...(c.sibling && { sibling: c.sibling }),
  });
  const missing = (c: Check): Finding => ({ frameId: c.frameId, problem: 'no', missing: true, sibling: c.sibling });
  const verdict = (checks: Check[], found: Finding[]) =>
    verdictOf({ checks, found, expected: checks.filter((c) => !c.sibling).length, reloaded: [], before: found });

  it('never fail an edit its own address shows, whatever they show', () => {
    expect(verdict([own, other], [differs(other)])).toEqual({ kind: 'verified' });
    expect(verdict([own, other], [missing(other)])).toEqual({ kind: 'verified' });
  });

  it('never save one its own address says did not land', () => {
    expect(verdict([own, other], [differs(own)])).toEqual({ kind: 'failed', problems: ['differs'] });
  });

  it('verify it alone when one of them shows it', () => {
    expect(verdict([alone], [])).toEqual({ kind: 'verified' });
    expect(verdict([alone, third], [differs(alone)])).toEqual({ kind: 'verified' });
    expect(verdict([alone, third], [missing(third)])).toEqual({ kind: 'verified' });
  });

  it('hold it when none does, for want of its own page', () => {
    const held = { kind: 'held', reason: NO_SIBLING_SHOWS, missing: false, unshown: true };
    expect(verdict([alone], [differs(alone)])).toEqual(held);
    expect(verdict([alone, third], [missing(alone), missing(third)])).toEqual(held);
  });

  it('show it where a class under a variant hides it at its own', () => {
    const hiddenOwn: Finding = { ...differs(own), hidden: true };
    expect(verdict([own, other], [hiddenOwn])).toEqual({ kind: 'verified' });
    expect(verdict([own, other], [hiddenOwn, { ...differs(other), hidden: true }])).toMatchObject({
      kind: 'held',
      reason: NO_SCREEN_SHOWS_BASE,
    });
  });
});
