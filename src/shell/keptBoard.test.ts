import { describe, expect, it } from 'vitest';
import { canMerge, type KeptEvent, type KeptState, keptName, keptNext, keptText, NOTHING_KEPT } from './keptBoard.ts';

const run = (...events: KeptEvent[]): KeptState => events.reduce(keptNext, NOTHING_KEPT);
const kept = (name: string): KeptEvent => ({ type: 'kept', data: { kind: 'kept', kept: name } });
const FIRST = '.canvas/board.json.unreadable';

describe('keptName', () => {
  it('takes only a name inside .canvas/', () => {
    expect(keptName({ kept: FIRST })).toBe(FIRST);
    expect(keptName({ kept: '.canvas/board.json.3.unreadable' })).toBe('.canvas/board.json.3.unreadable');
    for (const bad of [
      '/etc/passwd',
      '../board.json.unreadable',
      '.canvas/../x.unreadable',
      'board.json.unreadable',
      7,
      null,
    ]) {
      expect(keptName({ kept: bad })).toBeNull();
    }
    expect(keptName(null)).toBeNull();
  });
});

describe('keptNext and keptText', () => {
  it('says nothing to begin with', () => {
    expect(keptText(NOTHING_KEPT)).toBeNull();
  });

  it('warns before a save that the file can not be read, and takes it back when the board changes', () => {
    expect(keptText(run({ type: 'unreadable' }))).toContain("can't be read");
    expect(keptText(run({ type: 'unreadable' }, { type: 'changed' }))).toBeNull();
  });

  it('names the file a save kept, in place of the warning', () => {
    const state = run({ type: 'unreadable' }, kept(FIRST));
    expect(keptText(state)).toContain(FIRST);
    expect(state.unreadable).toBe(false);
  });

  it('is not undone by the save that kept it announcing itself', () => {
    expect(keptText(run(kept(FIRST), { type: 'changed' }))).toContain(FIRST);
  });

  it('shows nothing for a name that is not inside .canvas/', () => {
    expect(keptText(run({ type: 'kept', data: { kept: '/somewhere/board.json.unreadable' } }))).toBeNull();
  });

  it('is dismissed, and not shown again for the same file, but is for another', () => {
    const dismissed = run(kept(FIRST), { type: 'dismiss' });
    expect(keptText(dismissed)).toBeNull();
    expect(keptText(keptNext(dismissed, kept(FIRST)))).toBeNull();
    expect(keptText(keptNext(dismissed, kept('.canvas/board.json.2.unreadable')))).toContain('board.json.2.unreadable');
  });

  it('dismisses the warning too', () => {
    expect(keptText(run({ type: 'unreadable' }, { type: 'dismiss' }))).toBeNull();
  });
});

describe('a board file left with the two sides of a merge', () => {
  const merge: KeptEvent = { type: 'unreadable', mergeable: true };

  it('offers to merge them, and says what that does', () => {
    expect(canMerge(run(merge))).toBe(true);
    expect(canMerge(run({ type: 'unreadable' }))).toBe(false);
    const text = keptText(run(merge)) ?? '';
    expect(text).toContain('Merge both sides');
    expect(text).toContain('next save keeps that file');
  });

  it('stops offering once the board changes, a save kept the file, or it is dismissed', () => {
    expect(canMerge(run(merge, { type: 'changed' }))).toBe(false);
    expect(canMerge(run(merge, kept(FIRST)))).toBe(false);
    expect(canMerge(run(merge, { type: 'dismiss' }))).toBe(false);
  });
});
