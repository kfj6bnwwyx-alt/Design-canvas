import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { isVerified } from './editSending.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';
import { recordToken } from './tokenEdits.ts';

const one = ctx();
/** The list with `prop` of an element changed; one context, so an element keeps its edit's id. */
const change = (list: TrackedEdit[], prop: string, to: string, id = 'a', c = one, from = '10px') =>
  recordChange(list, el(id), prop, same(from, to), same(from, to), c);
const read = (list: TrackedEdit[]) => list.map((t) => t.edit.changes.map((c) => `${c.prop}:${c.from}>${c.to}`));
/** As read back from the project: other objects, saying the same. */
const reread = (list: TrackedEdit[]): TrackedEdit[] => JSON.parse(JSON.stringify(list));

describe('mergeEdits', () => {
  const base = change([], 'gap', '20px');

  it('keeps an edit each side made, and each side’s changes to one edit', () => {
    const mine = change(change(base, 'width', '30px'), 'gap', '5px', 'b');
    const theirs = reread(change(base, 'height', '40px'));
    expect(read(mergeEdits(base, mine, theirs))).toEqual([
      ['gap:10px>20px', 'height:10px>40px', 'width:10px>30px'],
      ['gap:10px>5px'],
    ]);
    // The raw values go with the changes they belong to.
    expect(Object.keys(mergeEdits(base, mine, theirs)[0].values).sort()).toEqual(['gap|', 'height|', 'width|']);
  });

  it('lets the later save have a property both changed, or the other side where that is asked', () => {
    const [mine, theirs] = [change(base, 'gap', '30px'), change(base, 'gap', '40px')];
    expect(read(mergeEdits(base, mine, theirs))).toEqual([['gap:10px>30px']]);
    expect(read(mergeEdits(base, mine, theirs, { prefer: 'theirs' }))).toEqual([['gap:10px>40px']]);
  });

  it('keeps a discard, on either side, when the other left the edit alone', () => {
    const two = change(base, 'gap', '5px', 'b');
    expect(mergeEdits(two, two, reread(two.slice(1)))).toEqual(two.slice(1));
    expect(mergeEdits(two, two.slice(1), reread(two))).toEqual(two.slice(1));
    expect(mergeEdits(two, [], reread(two))).toEqual([]);
  });

  it('of an edit one side discarded, keeps only what the other changed since', () => {
    const more = change(base, 'width', '30px');
    expect(read(mergeEdits(base, more, []))).toEqual([['width:10px>30px']]);
    expect(read(mergeEdits(base, [], more))).toEqual([['width:10px>30px']]);
  });

  it('leaves an edit one side touched just as it is, so a sent or verified one stays so', () => {
    const [sent] = change(base, 'width', '30px');
    const held = { [sent.edit.id]: { ...sent.edit, status: 'verified' as const } };
    const behind = change(base, 'gap', '5px', 'b');
    for (const merged of [mergeEdits(base, behind, reread([sent])), mergeEdits(base, [sent], reread(behind))]) {
      expect(isVerified(merged[0], held)).toBe(true);
      expect(merged).toHaveLength(2);
    }
  });

  it('puts two new edits of one element together under the project’s id, unless Claude was sent one', () => {
    const other = ctx();
    other.idFor = () => 'e_othr_01';
    const mine = change([], 'width', '30px', 'a', other);
    const merged = mergeEdits([], mine, base);
    expect(merged.map((t) => t.edit.id)).toEqual([base[0].edit.id]);
    expect(read(merged)).toEqual([['gap:10px>20px', 'width:10px>30px']]);
    for (const id of [base[0].edit.id, 'e_othr_01'])
      expect(mergeEdits([], mine, base, { isSent: (i) => i === id })).toHaveLength(2);
  });

  it('never puts a token’s edit together from two', () => {
    const token = (to: string, from = 'red', computed?: string, restart = false) =>
      recordToken(base, { name: '--brand', from, to, ...(computed && { computed }), restart }, one);
    const was = token('blue');
    const mine = token('green');
    const theirs = token('pink', 'var(--x)', 'black', true);
    expect(mergeEdits(was, mine, theirs)[1]).toEqual(mine[1]);
    expect(mergeEdits(was, was, theirs)[1]).toEqual(theirs[1]);
  });
});
