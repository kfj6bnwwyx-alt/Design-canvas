import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { changeKey, recordChange, type TrackedEdit } from './edits.ts';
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
    const other = recordChange([], el('b'), 'gap', same('8px', '12px'), same('8px', '12px'), ctx());
    expect(rebaseUndone(other, edit('20px', 'pt-5'), verified)).toBe(other);
  });
});
