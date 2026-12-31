import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { DEVICES } from '../model/viewport.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { differing, expectedOn, type Instance, judged, movesOf, saidOfEvery } from './otherInstances.ts';

const PLACE = 'src/Button.tsx:5:5';
const phone = DEVICES[3];
const edit = (reach: 'every' | 'one', more: object = {}, changes: object[] = [{ prop: 'gap' }], values = {}) =>
  ({
    group: '',
    edit: {
      id: reach,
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

  it('are judged for a change to a component, with why where they can’t be', () => {
    expect(judged(edit('every'), [])).toBe('every');
    expect(judged(edit('one'), [])).toBe('one');
    expect(judged(edit('one', { inList: true }), [])).toEqual({ why: 'the rows of a list change together' });
    const every = edit('every');
    expect(judged(edit('one'), [every])).toEqual({ why: 'another edit changes the same for every B' });
    expect(judged(edit('one'), [edit('every', {}, [{ prop: 'width' }])])).toBe('one');
    expect(judged(edit('one'), [every], (t) => t === every)).toBe('one');
    expect(judged({ edit: { element: { source: PLACE } }, values: {} } as unknown as TrackedEdit, [])).toBeNull();
  });

  it('that differ are only said', () => {
    const seen = differing([{ want, instances: [at('8px'), at('1px'), at('1px')] }]);
    expect(saidOfEvery(seen)).toEqual({ note: '2 of 3 others look different, perhaps a variant' });
    expect(saidOfEvery(differing([{ want, instances: [at('8px')] }]))).toEqual({});
  });

  it('are never said to have stayed as they were where they took some of what was asked', () => {
    const two = { gap: '8px', 'border-radius': '4px' };
    const has = (gap: string, radius: string) =>
      ({ styles: { gap, 'border-radius': radius } as Record<StyleProp, string>, wanted: {}, like: true }) as Instance;
    const said = (instances: Instance[]) => saidOfEvery(differing([{ want: two, instances }])).note;
    expect(said([has('8px', '9px'), has('8px', '9px')])).toBe('2 of 2 others look different in border-radius');
    expect(said([has('8px', '9px'), has('1px', '4px')])).toBe('2 of 2 others look different in gap and border-radius');
    expect(said([has('8px', '4px'), has('1px', '9px')])).toBe('1 of 2 others looks different');
    expect(said([has('1px', '9px'), has('1px', '9px')])).toMatch(/^None of the 2 others changed\./);
  });

  it('changed too only where they moved to what was wanted', () => {
    const changed = (before: Instance[], after: Instance[]) => movesOf(want, before, after)?.changed.length;
    expect(changed([at('1px'), at('1px')], [at('8px'), at('1px')])).toBe(1);
    expect(changed([at('8px')], [at('8px')])).toBe(0);
    expect(changed([at('1px')], [at('2px')])).toBe(0);
    expect(movesOf(want, [at('1px')], [at('2px')])?.strayed).toEqual([['gap']]);
    expect(movesOf(want, [at('1px')], [at('8px'), at('8px')])).toBeNull();
  });
});
