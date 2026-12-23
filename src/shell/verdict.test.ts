import { describe, expect, it } from 'vitest';
import type { Finding } from './reloadForCheck.ts';
import { NO_SCREEN_SHOWS_BASE } from './variantOverride.ts';
import { verdictOf } from './verdict.ts';

const wrong: Finding = { frameId: 'a', problem: 'padding-top: wanted 2px, got 1px' };
const hidden: Finding = { ...wrong, hidden: true };
const check = (found: Finding[], expected = 1) => verdictOf({ found, expected });

describe('verdictOf', () => {
  it('verifies when nothing is wrong, or only some values a variant holds are', () => {
    expect(check([])).toEqual({ kind: 'verified' });
    expect(check([hidden], 2)).toEqual({ kind: 'verified' });
  });

  it('holds when every value checked is a variant’s', () => {
    expect(check([hidden])).toEqual({ kind: 'held', reason: NO_SCREEN_SHOWS_BASE });
  });

  it('fails with what is wrong, leaving out what a variant holds', () => {
    expect(check([wrong, { ...hidden, problem: 'other' }], 2)).toEqual({ kind: 'failed', problems: [wrong.problem] });
  });
});
