import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import type { TrackedEdit } from './edits.ts';
import { changedToo, differing, expectedOn, type Instance, judged, othersNote } from './otherInstances.ts';
import { DEVICES } from './viewport.ts';

const PLACE = 'src/Button.tsx:5:5';
const phone = DEVICES[3];
const edit = (reach: 'every' | 'one', more: object = {}, changes: object[] = [{ prop: 'gap' }], values = {}) =>
  ({
    edit: {
      element: { source: PLACE },
      componentReach: { name: 'B', file: 'src/Button.tsx', line: 3, reach, ...more },
      changes,
    },
    values,
  }) as unknown as TrackedEdit;
const at = (value: string) => ({ styles: { gap: value }, wanted: { gap: { value: '8px' } } }) as unknown as Instance;
const want = { gap: '8px' };

describe('the other instances', () => {
  it('are asked for what the edit asks at their screen’s size', () => {
    const t = edit('every', {}, [{ prop: 'gap' }, { prop: 'gap', media: phone.media }], {
      'gap|': { from: '1px', to: '8px' },
      [`gap|${phone.media}`]: { from: '1px', to: '4px' },
    });
    const frame = (device: string) => ({ id: 'a', path: '/', device, x: 0, y: 0 }) as FrameModel;
    expect(expectedOn(t, frame(phone.name))).toEqual({ gap: '4px' });
    expect(expectedOn(t, frame('Desktop'))).toEqual({ gap: '8px' });
  });

  it('are judged for a change to a component, not for a list’s rows or beside a change to every one', () => {
    expect(judged(edit('every'), [])).toBe('every');
    expect(judged(edit('one'), [])).toBe('one');
    expect(judged(edit('one', { inList: true }), [])).toBeNull();
    expect(judged(edit('one'), [edit('every')])).toBeNull();
    expect(judged({ edit: { element: { source: PLACE } }, values: {} } as unknown as TrackedEdit, [])).toBeNull();
  });

  it('that differ are only said', () => {
    const others = differing([{ want, instances: [at('8px'), at('1px'), at('1px')] }]);
    expect(othersNote(others)).toBe('2 of 3 look different, perhaps a variant');
    expect(othersNote({ looked: 3, differ: 0 })).toBeUndefined();
  });

  it('changed too only where they moved to what was wanted', () => {
    expect(changedToo(want, [at('1px'), at('1px')], [at('8px'), at('1px')])).toBe(1);
    expect(changedToo(want, [at('8px')], [at('8px')])).toBe(0);
    expect(changedToo(want, [at('1px')], [at('2px')])).toBe(0);
    expect(changedToo(want, [at('1px')], [at('8px'), at('8px')])).toBe(0);
  });
});
