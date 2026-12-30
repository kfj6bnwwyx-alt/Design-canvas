import { describe, expect, it } from 'vitest';
import type { OnBoard } from './instanceCounts.ts';
import { reachLine, reachWords } from './reachWords.ts';

const on = (more: Partial<OnBoard>): OnBoard => ({
  count: 9,
  screens: 3,
  waiting: 0,
  atLeast: false,
  unsure: false,
  unmarked: false,
  first: 'a',
  ...more,
});
const note = (o: OnBoard | null, more: object = {}) =>
  reachWords({ name: 'Button', uses: 14, on: o, marked: true, inList: false, ...more }).everyNote;

describe('the switch’s words', () => {
  it('names both ways', () => {
    const words = reachWords({ name: 'Button', uses: 14, on: on({}), marked: true, inList: false });
    expect(words).toEqual({
      every: 'Every Button',
      everyNote: '9 found on the board, 14 files',
      one: 'Only this one',
      oneNote: 'the one place it’s used',
    });
    expect(reachWords({ name: 'Row', uses: 1, on: null, marked: true, inList: true })).toMatchObject({
      everyNote: '1 file',
      one: 'Every row of this list',
      oneNote: null,
    });
  });

  it('says a count only as far as it was counted, and never that there are none', () => {
    expect(note(on({ atLeast: true }))).toBe('at least 9 found on the board, 14 files');
    expect(note(on({ waiting: 1 }))).toBe('at least 9 found on the board, 14 files');
    expect(note(on({ unsure: true }))).toBe('about 9 found on the board, 14 files');
    expect(note(on({ count: 0 }))).toBe('14 files');
    expect(note(on({ count: 0, unmarked: true }))).toBe('can’t count these here, 14 files');
  });

  it('says the preview is on this one where the page doesn’t say where elements are written', () => {
    expect(note(on({}), { marked: false })).toBe('14 files, preview on this one');
  });

  it('says on an edit’s row how far it goes', () => {
    const at = { name: 'Button', file: 'src/Button.tsx', line: 1 };
    expect(reachLine({ ...at, reach: 'every' })).toBe('Changes every Button');
    expect(reachLine({ ...at, reach: 'one' })).toBe('Changes only where this one is used');
    expect(reachLine({ ...at, reach: 'one', inList: true })).toBe('Changes every row of this list');
  });
});
