import { describe, expect, it } from 'vitest';
import type { Edit } from '../shared/edit.ts';
import type { TrackedEdit } from './edits.ts';
import { landedSends, putBackLanded, standingNotes, takenBackNotes, undoneSends } from './takenBack.ts';

const change = (to: string) => ({ prop: 'font-size', from: '14px', to });
const tracked = (id: string, to: string) => ({ edit: { id, changes: [change(to)] } }) as unknown as TrackedEdit;
const sentAs = (id: string, to: string, status: Edit['status'] = 'pending') => ({
  [id]: { id, status, changes: [change(to)] } as unknown as Edit,
});

describe('undoneSends', () => {
  it('takes back a waiting edit that undo takes off the board', () => {
    expect(undoneSends([tracked('a', '24px')], [], sentAs('a', '24px'))).toEqual(['a']);
  });

  it('takes back one that was waiting as the board had it and no longer is', () => {
    expect(undoneSends([tracked('a', '24px')], [tracked('a', '20px')], sentAs('a', '24px'))).toEqual(['a']);
  });

  it('leaves a send alone when undo only undoes a change made since', () => {
    expect(undoneSends([tracked('a', '30px')], [tracked('a', '24px')], sentAs('a', '24px'))).toEqual([]);
  });

  it('leaves alone what is applied, verified or never sent', () => {
    const from = [tracked('a', '24px')];
    expect(undoneSends(from, [], sentAs('a', '24px', 'applied'))).toEqual([]);
    expect(undoneSends(from, [], {})).toEqual([]);
  });
});

describe('notes', () => {
  const notes = takenBackNotes(['a', 'b'], sentAs('b', '24px'), (id) => id);

  it('says which Claude kept', () => {
    expect(notes.map((n) => n.outcome)).toEqual(['withdrawn', 'kept']);
  });

  it('lets go of one sent again, and of a kept one that redo put back', () => {
    const again = standingNotes(notes, [], { ...sentAs('a', '24px'), ...sentAs('b', '24px') });
    expect(again.map((n) => n.id)).toEqual(['b']);
    expect(standingNotes(notes, [tracked('b', '24px')], sentAs('b', '24px')).map((n) => n.id)).toEqual(['a']);
  });
});

describe('a kept one that is applied after all', () => {
  const was = {
    frameId: 'f',
    group: '',
    edit: { id: 'a', changes: [change('24px')] },
    values: { 'font-size|': { from: '14px', to: '24px' } },
  } as unknown as TrackedEdit;
  const notes = takenBackNotes(
    ['a'],
    sentAs('a', '24px'),
    (id) => id,
    () => was,
  );

  it('lands only once it is applied', () => {
    expect(landedSends(notes, sentAs('a', '24px'))).toEqual([]);
    expect(landedSends(notes, sentAs('a', '24px', 'applied'))).toEqual([was]);
    expect(landedSends(notes, sentAs('a', '24px', 'verified'))).toEqual([was]);
  });

  it('comes back as a change to put the old value back', () => {
    const [back] = putBackLanded([], [was]);
    expect(back.putBack).toBe(true);
    expect(back.edit.changes).toMatchObject([{ prop: 'font-size', from: '24px', to: '14px' }]);
  });
});
