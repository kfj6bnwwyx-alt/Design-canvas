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

describe('which side a merge keeps, and a file that reads again', () => {
  const merge: KeptEvent = { type: 'unreadable', mergeable: true, sides: ['HEAD', 'origin/main'] };

  it('names the side it keeps and the one it does not', () => {
    const text = keptText(run(merge)) ?? '';
    expect(text).toContain('keeps the side marked "HEAD"');
    expect(text).toContain('not "origin/main"');
    expect(text).toContain('yours in a merge');
  });

  it('claims nothing about merge or rebase for a side that is not marked HEAD', () => {
    const text = keptText(run({ ...merge, sides: ['Updated upstream', 'Stashed changes'] })) ?? '';
    expect(text).toContain('keeps the side marked "Updated upstream"');
    expect(text).not.toContain('rebase');
  });

  it('says the top side when the markers carry no names', () => {
    expect(keptText(run({ ...merge, sides: ['', ''] }))).toContain('keeps the top side');
  });

  it('says the file reads again in place of the warning, until dismissed', () => {
    const again = run(merge, { type: 'readable' });
    expect(keptText(again)).toContain('reads again');
    expect(canMerge(again)).toBe(false);
    // A board taken from that file doesn't take the news away.
    expect(keptText(keptNext(again, { type: 'changed' }))).toContain('reads again');
    expect(keptText(keptNext(again, { type: 'dismiss' }))).toBeNull();
    expect(keptText(keptNext(again, merge))).toContain('git merge');
  });

  it('says nothing about a file reading again to a tab that was not warned', () => {
    expect(keptText(run({ type: 'readable' }))).toBeNull();
  });
});

describe("a newer canvas's board on disk", () => {
  const newer: KeptEvent = { type: 'unreadable', newer: true };

  it('says to update the canvas, before a save keeps the file', () => {
    const text = keptText(run(newer)) ?? '';
    expect(text).toContain('from a newer version of the canvas');
    expect(text).toContain('Update the canvas');
  });

  it('names the file to put back once a save has kept it', () => {
    const text = keptText(run(newer, { type: 'kept', data: { kind: 'kept', kept: FIRST, newer: true } })) ?? '';
    expect(text).toContain('Update the canvas');
    expect(text).toContain(`rename ${FIRST} to board.json`);
  });
});
