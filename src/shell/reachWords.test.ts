import { describe, expect, it } from 'vitest';
import { type OnBoard, ofCountable, onBoardText } from './instanceCounts.ts';
import { reachLine, reachWords } from './reachWords.ts';

const on = (more: Partial<OnBoard>): OnBoard => ({
  count: 9,
  screens: 3,
  waiting: 0,
  atLeast: false,
  unsure: false,
  unmarked: false,
  first: 'a',
  told: false,
  tells: false,
  ...more,
});
const note = (o: OnBoard | null, more: object = {}) =>
  reachWords({ name: 'Button', uses: 14, partial: false, on: o, marked: true, inList: false, ...more }).everyNote;

describe('the switch’s words', () => {
  it('names both ways', () => {
    const words = reachWords({ name: 'Button', uses: 14, partial: false, on: on({}), marked: true, inList: false });
    expect(words).toEqual({
      every: 'Every Button',
      everyNote: '9 found on the board, 14 files',
      one: 'Only this one',
      oneNote: 'the one place it’s used',
    });
    expect(reachWords({ name: 'Row', uses: 1, partial: false, on: null, marked: true, inList: true })).toMatchObject({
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

  it('says no more than the component’s page where not every one can be told', () => {
    expect(note(ofCountable(on({}), 'no'))).toBe('can’t count these here, 14 files');
    expect(note(ofCountable(on({ count: 0, atLeast: false }), 'no'))).toBe('can’t count these here, 14 files');
    expect(note(ofCountable(on({}), 'some'))).toBe('at least 9 found on the board, 14 files');
    expect(note(ofCountable(on({ count: 0 }), 'some'))).toBe('14 files');
    // Wherever the page hedges, so does the switch.
    for (const one of [on({ atLeast: true }), on({ unsure: true }), on({ atLeast: true, unsure: true })]) {
      const hedge = onBoardText(one).split(' 9 ')[0].toLowerCase();
      expect(note(one)).toBe(`${hedge} 9 found on the board, 14 files`);
    }
  });

  it('says at least that many, of both, where not all the uses could be read, as the component’s page does', () => {
    expect(note(on({}), { partial: true })).toBe('at least 9 found on the board, at least 14 files');
    expect(note(on({}), { partial: true, marked: false })).toBe('at least 14 files, preview on this one');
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
