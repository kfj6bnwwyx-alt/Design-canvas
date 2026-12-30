import { describe, expect, it } from 'vitest';
import type { Edit } from '../shared/edit.ts';
import type { LiveToken } from '../shared/tokens.ts';
import {
  ADDED_UNUSED,
  addedVerdict,
  NOT_FOUND,
  NOT_ON_PAGE,
  pageFindings,
  pageProblems,
  shownByPreview,
} from './addedCheck.ts';
import { ctx } from './editFixtures.ts';
import { recordToken } from './tokenEdits.ts';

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

  it.each(['var(--clay, #fff)', 'var( --clay )'])('takes %s in a stylesheet for the reference asked for', (value) => {
    const ref = { name: '--action', want: 'var(--clay)' };
    expect(addedVerdict(ref, null, file(value))).toEqual({ kind: 'verified', reason: ADDED_UNUSED });
    expect(addedVerdict(ref, null, file('var(--other)')).kind).toBe('failed');
    expect(addedVerdict(ref, null, file('#cd6f49')).kind).toBe('failed');
  });

  it('takes no declaration off the root for another value', () => {
    const dark = [{ file: 'src/app.css', value: '#000', where: '.dark' }];
    expect(addedVerdict(want, null, dark)).toEqual({ kind: 'wait', reason: NOT_FOUND });
    expect(addedVerdict(want, null, dark.concat({ ...dark[0], value: want.want }))).toEqual({
      kind: 'wait',
      reason: NOT_FOUND,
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
    // Not found is not wrong: the canvas reads only some of a project's sheets.
    expect(addedVerdict(want, null, [])).toEqual({ kind: 'wait', reason: NOT_FOUND });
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

describe('a token that only the preview shows', () => {
  const edit = recordToken([], { name: '--clay', from: '', to: want.want, added: true }, ctx())[0];
  const sent = (status: Edit['status'], reason?: string): Edit => ({ ...edit.edit, status, reason });
  const none = () => false;

  it('is one verified with no page using it, until a page declares it', () => {
    expect(shownByPreview(edit, sent('verified', ADDED_UNUSED), none)).toBe(true);
    expect(shownByPreview(edit, sent('verified', ADDED_UNUSED), (name) => name === '--clay')).toBe(false);
  });

  it('is not one a page showed, one still being checked, or one changed since', () => {
    expect(shownByPreview(edit, sent('verified'), none)).toBe(false);
    expect(shownByPreview(edit, sent('applied'), none)).toBe(false);
    expect(shownByPreview(edit, undefined, none)).toBe(false);
    const changed = { ...edit, edit: { ...edit.edit, changes: [{ ...edit.edit.changes[0], to: '#000' }] } };
    expect(shownByPreview(changed, sent('verified', ADDED_UNUSED), none)).toBe(false);
  });
});
