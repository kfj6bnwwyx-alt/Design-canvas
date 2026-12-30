import { describe, expect, it } from 'vitest';
import type { LiveToken } from '../shared/tokens.ts';
import { addedVerdict, NOT_ON_PAGE, pageFindings, pageProblems } from './addedCheck.ts';

const want = { name: '--clay', want: 'oklch(0.72 0.11 75)' };
const file = (value: string) => [{ file: 'src/app.css', value }];

describe('addedVerdict', () => {
  it('goes by the open pages that declare it, without the stylesheets', () => {
    expect(addedVerdict(want, [], null)).toEqual({ kind: 'verified' });
    expect(addedVerdict(want, ['--clay: wanted a, got b'], null)).toEqual({
      kind: 'failed',
      reason: '--clay: wanted a, got b',
    });
  });

  it('goes by the stylesheets where no open page declares it', () => {
    expect(addedVerdict(want, null, file('#fff').concat(file(want.want)))).toEqual({
      kind: 'verified',
      reason: 'Added. No open page uses it yet.',
    });
    expect(addedVerdict(want, null, file('#fff'))).toEqual({
      kind: 'failed',
      reason: '--clay: wanted oklch(0.72 0.11 75), declared as #fff in src/app.css',
    });
    expect(addedVerdict(want, null, [])).toEqual({
      kind: 'failed',
      reason: '--clay: not found in the project’s stylesheets',
    });
    expect(addedVerdict(want, null, null)).toEqual({ kind: 'wait' });
  });
});

describe('what the open screens say of a new token', () => {
  const has = (value: string): LiveToken[] => [{ name: '--clay', value }];

  it('is judged on the screens that declare it, the others left out', () => {
    const found = pageFindings(want, [
      { frameId: 'a', got: has(want.want) },
      { frameId: 'b', got: [] },
      { frameId: 'c', got: null },
    ]);
    expect(found).toEqual([]);
    expect(pageProblems(found)).toEqual([]);
    const wrong = pageFindings(want, [
      { frameId: 'a', got: has('#fff') },
      { frameId: 'b', got: [] },
    ]);
    expect(wrong.map((f) => f.frameId)).toEqual(['a']);
    expect(pageProblems(wrong)).toEqual(['--clay: wanted oklch(0.72 0.11 75), got #fff']);
  });

  it('has every screen still to show it where none declares it', () => {
    const found = pageFindings(want, [{ frameId: 'a', got: [] }]);
    expect(found).toEqual([{ frameId: 'a', problem: NOT_ON_PAGE }]);
    expect(pageProblems(found)).toBeNull();
  });

  it('is nothing seen, and no screen to reload, with no screen at all', () => {
    const found = pageFindings(want, []);
    expect(found).toEqual([{ frameId: '', problem: NOT_ON_PAGE, hidden: true }]);
    expect(pageProblems(found)).toBeNull();
  });
});
