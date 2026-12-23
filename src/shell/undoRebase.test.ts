import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { changeKey, recordChange, type TrackedEdit } from './edits.ts';
import { noteVerified, type SourceLedger } from './sourceLedger.ts';
import { recordToken } from './tokenEdits.ts';
import { rebaseUndone } from './undoRebase.ts';

const verified = () => true;
const notVerified = () => false;

describe('rebaseUndone', () => {
  const edit = (to: string, cls: string): TrackedEdit[] =>
    recordChange([], el('a'), 'padding-top', same('12px', to), { from: 'pt-3', to: cls }, ctx());

  it('re-bases the undone change on the verified one it leaves', () => {
    const undone = edit('16px', 'pt-4');
    const source = edit('20px', 'pt-5');
    const [back] = rebaseUndone(undone, source, verified);
    const key = changeKey('padding-top', null);
    expect(back.edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-5', to: 'pt-4' }]);
    expect(back.values[key]).toEqual({ from: '20px', to: '16px' });
  });

  it('drops a change that goes back to what the source holds', () => {
    expect(rebaseUndone(edit('20px', 'pt-5'), edit('20px', 'pt-5'), verified)).toEqual([]);
  });

  it('leaves the list alone when the edit it leaves was not verified', () => {
    const undone = edit('16px', 'pt-4');
    expect(rebaseUndone(undone, edit('20px', 'pt-5'), notVerified)).toBe(undone);
  });

  it('leaves an edit the source has no record of, and a change the verified one does not name', () => {
    const undone = recordChange(edit('16px', 'pt-4'), el('a'), 'gap', same('8px', '12px'), same('8px', '12px'), ctx());
    const [back] = rebaseUndone(undone, edit('20px', 'pt-5'), verified);
    expect(back.edit.changes).toEqual([
      { prop: 'padding-top', from: 'pt-5', to: 'pt-4' },
      { prop: 'gap', from: '8px', to: '12px' },
    ]);
    // Another element's edit is left as it is; the one undo takes off comes back as a change to send.
    const mine = recordChange([], el('b'), 'gap', same('8px', '12px'), same('8px', '12px'), ctx());
    const other = mine.map((t) => ({ ...t, edit: { ...t.edit, id: 'e_other' } }) as TrackedEdit);
    const both = rebaseUndone(other, edit('20px', 'pt-5'), verified);
    expect(both[0]).toBe(other[0]);
    expect(both[1].edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-5', to: 'pt-3' }]);
  });

  it('leaves a change that puts the old value back when undo takes a verified edit off the list', () => {
    const source = edit('20px', 'pt-5');
    const [back] = rebaseUndone([], source, verified);
    expect(back.edit.id).toBe(source[0].edit.id);
    expect(back.edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-5', to: 'pt-3' }]);
    expect(back.values[changeKey('padding-top', null)]).toEqual({ from: '20px', to: '12px' });
    expect(back.putBack).toBe(true);
    expect(rebaseUndone([], source, notVerified)).toEqual([]);
  });

  it('keeps the change to put back through another undo, and takes it off on redo', () => {
    const source = edit('20px', 'pt-5');
    const ledger: SourceLedger = new Map();
    const inSource = (t: TrackedEdit) => t === source[0];
    const standing = (t: TrackedEdit) => t === source[0];
    const back = rebaseUndone([], source, inSource, ledger);
    // Undone further, past the put-back: the source still holds the value.
    const [again] = rebaseUndone([], back, inSource, ledger);
    expect(again.edit.changes).toEqual(back[0].edit.changes);
    // Redone: the step is the verified edit, as it was.
    expect(rebaseUndone(source, back, inSource, ledger, standing)).toBe(source);
  });

  it('puts back to the first value of all, after an edit was verified, changed and verified again', () => {
    const c = ctx();
    const first = edit('16px', 'pt-4');
    const ledger: SourceLedger = new Map();
    noteVerified(ledger, first, verified);
    const second = recordChange(first, el('a'), 'padding-top', same('16px', '20px'), same('pt-4', 'pt-5'), {
      ...c,
      verified,
    });
    noteVerified(ledger, second, verified);
    const [back] = rebaseUndone([], second, verified, ledger);
    expect(back.edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-5', to: 'pt-3' }]);
  });

  it('puts a token back to the declaration the source had', () => {
    const list = recordToken([], { name: '--brand', from: 'red', to: 'blue' }, ctx());
    const [back] = rebaseUndone([], list, verified);
    expect(back.edit.changes).toEqual([{ prop: '--brand', from: 'blue', to: 'red' }]);
    expect(back.values).toEqual({ [changeKey('--brand', null)]: { from: 'blue', to: 'red' } });
  });

  it('drops a change the source holds from before, which the edit let go of as it was changed again', () => {
    const c = ctx();
    const first = recordChange(edit('16px', 'pt-4'), el('a'), 'gap', same('8px', '12px'), same('8px', '12px'), c);
    const ledger: SourceLedger = new Map();
    noteVerified(ledger, first, verified);
    // Changed again once verified: it starts over with the one change, which is sent and verified too.
    const second = recordChange(first, el('a'), 'padding-top', same('16px', '20px'), same('pt-4', 'pt-5'), {
      ...c,
      verified,
    });
    noteVerified(ledger, second, verified);
    const [back] = rebaseUndone(first, second, verified, ledger);
    expect(back.edit.changes).toEqual([{ prop: 'padding-top', from: 'pt-5', to: 'pt-4' }]);
    expect(Object.keys(back.values)).toEqual([changeKey('padding-top', null)]);
  });

  it('starts such a change from what the source holds, when that is another value', () => {
    const c = ctx();
    const with12 = recordChange(edit('16px', 'pt-4'), el('a'), 'gap', same('8px', '12px'), same('8px', '12px'), c);
    const with14 = recordChange(with12, el('a'), 'gap', same('8px', '14px'), same('8px', '14px'), c);
    const ledger: SourceLedger = new Map();
    noteVerified(ledger, with14, verified);
    const [back] = rebaseUndone(with12, edit('20px', 'pt-5'), verified, ledger);
    expect(back.edit.changes[1]).toEqual({ prop: 'gap', from: '14px', to: '12px' });
  });

  it('starts a token’s edit from the declaration the source holds, and drops one back at it', () => {
    const c = ctx();
    const token = (list: TrackedEdit[], from: string, to: string, restart = false, computed?: string) =>
      recordToken(list, { name: '--brand', from, to, restart, ...(computed && { computed }) }, c);
    const first = token([], 'var(--red)', 'blue', false, 'rgb(255, 0, 0)');
    const second = token(first, 'blue', 'green', true);
    const [back] = rebaseUndone(first, second, verified);
    expect(back.edit.changes).toEqual([{ prop: '--brand', from: 'green', to: 'blue' }]);
    expect(back.values).toEqual({ [changeKey('--brand', null)]: { from: 'green', to: 'blue' } });
    expect(back.edit.token).toEqual({ name: '--brand' });
    expect(rebaseUndone(token([], 'red', 'green'), second, verified)).toEqual([]);
    expect(rebaseUndone(first, second, notVerified)).toBe(first);
  });
});
