import { describe, expect, it } from 'vitest';
import { withEditsCarried } from './carriedEdits.ts';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';

const c = ctx();
const change = (list: TrackedEdit[], prop: string, to: string, id = 'a') =>
  recordChange(list, el(id), prop, same('10px', to), same('10px', to), c);
const read = (list: TrackedEdit[]) => list.map((t) => t.edit.changes.map((x) => `${x.prop}:${x.to}`).join());
const step = (edits: TrackedEdit[]) => ({ edits });

describe('withEditsCarried', () => {
  const [none, mine] = [[] as TrackedEdit[], change([], 'gap', '20px')];

  it('puts another browser’s edit in every step, and leaves this tab’s own to undo', () => {
    const after = mergeEdits(none, mine, change([], 'width', '5px', 'b'));
    const out = withEditsCarried({ before: mine, after, n: 1 })({
      past: [step(none)],
      present: step(mine),
      future: [step(change(mine, 'gap', '30px'))],
    });
    expect(out.past.map((s) => read(s.edits))).toEqual([['width:5px']]);
    expect(out.present.edits).toBe(after);
    expect(out.future.map((s) => read(s.edits))).toEqual([['width:5px', 'gap:30px']]);
  });

  it('has what the other browser changed or discarded as it left it, in every step', () => {
    const changed = change(mine, 'gap', '40px');
    const h = { past: [step(change(mine, 'gap', '15px'))], present: step(mine), future: [] };
    expect(read(withEditsCarried({ before: mine, after: changed, n: 1 })(h).past[0].edits)).toEqual(['gap:40px']);
    const kept = { past: [step(mine)], present: step(mine), future: [] };
    expect(withEditsCarried({ before: mine, after: none, n: 1 })(kept).past[0].edits).toEqual([]);
  });

  it('keeps a step for a change of this tab’s not yet recorded, and steps that shared a list sharing one', () => {
    const after = change(mine, 'width', '5px', 'b');
    const out = withEditsCarried({ before: mine, after, n: 1 })({
      past: [step(none), step(none)],
      present: step(none),
      future: [step(mine)],
    });
    expect(out.past).toHaveLength(3);
    expect(out.past[2].edits).toBe(out.past[0].edits);
    expect(out.future).toEqual([]);
  });
});
