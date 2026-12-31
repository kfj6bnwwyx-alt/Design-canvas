import { describe, expect, it } from 'vitest';
import type { ComponentReach } from '../shared/edit.ts';
import { ctx, el, same } from './editFixtures.ts';
import { setReach, stampReach } from './editReach.ts';
import { isVerified } from './editSending.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';
import { reanchored } from './reanchor.ts';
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

  it('puts two new edits of one element together under the project’s id', () => {
    const other = ctx();
    other.idFor = () => 'e_othr_01';
    const mine = change([], 'width', '30px', 'a', other);
    const merged = mergeEdits([], mine, base);
    expect(merged.map((t) => t.edit.id)).toEqual([base[0].edit.id]);
    expect(read(merged)).toEqual([['gap:10px>20px', 'width:10px>30px']]);
    // Claude knows both, so both stay.
    expect(mergeEdits([], mine, base, { isSent: () => true })).toHaveLength(2);
  });

  describe('when Claude was sent one of the two', () => {
    const other = ctx();
    other.idFor = () => 'e_othr_01';
    const sent = base;
    const unsent = change(change([], 'gap', '33px', 'a', other), 'width', '30px', 'a', other);
    const isSent = (id: string) => id === sent[0].edit.id;
    const both = [['gap:10px>33px', 'width:10px>30px']];

    it('keeps the sent one’s id, and the unsent change stands, whichever side each is on', () => {
      for (const merged of [mergeEdits([], unsent, sent, { isSent }), mergeEdits([], sent, unsent, { isSent })]) {
        expect(merged.map((t) => t.edit.id)).toEqual([sent[0].edit.id]);
        expect(read(merged).map((c) => [...c].sort())).toEqual(both);
      }
    });

    it('takes the unsent change alone once the sent one is verified: the rest is in the source', () => {
      const more = change(sent, 'margin', '2px');
      const merged = mergeEdits([], unsent, more, { isSent, isVerified: (t) => isSent(t.edit.id) });
      expect(merged.map((t) => t.edit.id)).toEqual([sent[0].edit.id]);
      expect(read(merged)).toEqual([['gap:10px>33px', 'width:10px>30px']]);
    });

    it('is one still when the other browser had saved its own and goes on changing it', () => {
      // This tab held `unsent`; the project has since folded it into the sent edit.
      const project = mergeEdits([], unsent, sent, { isSent });
      const mine = change(unsent, 'height', '40px', 'a', other);
      const merged = mergeEdits(unsent, mine, project, { isSent });
      expect(merged.map((t) => t.edit.id)).toEqual([sent[0].edit.id]);
      expect(read(merged)[0]).toContain('height:10px>40px');
    });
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

describe('merging how far an edit to a component goes', () => {
  const every: ComponentReach = { name: 'Button', file: 'src/ui/Button.tsx', line: 3, reach: 'every' };
  const base = recordChange([], el('a'), 'gap', same('1px', '2px'), same('1px', '2px'), {
    ...ctx(),
    reachOf: () => every,
  });
  const flipped = setReach(base, base[0].elementId, 'one');
  const reachOf = (list: TrackedEdit[]) => list[0].edit.componentReach;

  it('keeps one tab’s choice and what the other learnt of its use, whichever saves last', () => {
    const learnt = stampReach(base, base[0].elementId, { ...every, usedIn: 'src/H.tsx:4:7' }, () => true);
    const both = { ...every, reach: 'one', usedIn: 'src/H.tsx:4:7' };
    expect(reachOf(mergeEdits(base, learnt, flipped))).toEqual(both);
    expect(reachOf(mergeEdits(base, flipped, learnt))).toEqual(both);
  });

  it('takes the component of the side that put the edit on another element, whichever saves last', () => {
    const picked = { ...el('b'), selector: '.b', text: 'Total', html: '<div class="b">' };
    const moved = base.map((t) => reanchored(t, picked, 'f1'));
    const card = { name: 'Card', file: 'src/ui/Card.tsx', line: 9, reach: 'every' as const };
    const known = stampReach(moved, picked.id, card, () => true);
    // The other tab also learnt that the old element's line moved.
    const other = stampReach(
      flipped,
      base[0].elementId,
      { ...every, usedIn: 'src/H.tsx:4:7' },
      () => true,
      'src/B.tsx:9:1',
    );
    for (const [mine, theirs] of [
      [known, other],
      [other, known],
    ]) {
      const [t] = mergeEdits(base, mine, theirs);
      expect(t.edit.componentReach).toEqual({ ...card, reach: 'one' });
      expect(t.edit.element).toEqual(known[0].edit.element);
    }
    // Before it is known which component that is in, none is said.
    for (const [mine, theirs] of [
      [moved, other],
      [other, moved],
    ])
      expect(reachOf(mergeEdits(base, mine, theirs))).toBeUndefined();
  });

  it('never puts together what is said of two components', () => {
    const card = { ...every, name: 'Card', file: 'src/ui/Card.tsx', line: 9 };
    const other = base.map((t) => ({ ...t, edit: { ...t.edit, componentReach: card } }) as TrackedEdit);
    expect(reachOf(mergeEdits(base, other, flipped))).toEqual(card);
    expect(reachOf(mergeEdits(base, flipped, other))).toEqual({ ...every, reach: 'one' });
  });
});

describe('mergeEdits with a new token one side removed', () => {
  const added = recordToken([], { name: '--clay', from: '', to: '#c96442', added: true }, one);
  const given = (list: TrackedEdit[]) =>
    recordChange(
      list,
      el('a'),
      'color',
      same('#000', 'var(--clay)'),
      { from: '#000', to: 'var(--clay)', token: '--clay' },
      one,
    );

  it('takes what the other side gave it along, on either side', () => {
    expect(mergeEdits(added, [], given(added))).toEqual([]);
    expect(mergeEdits(added, given(added), [])).toEqual([]);
  });

  it('keeps the uses of one that is in the source by then', () => {
    const merged = mergeEdits(added, [], given(added), { isVerified: (t) => !!t.edit.token?.added });
    expect(merged.map((t) => t.edit.changes[0].to)).toEqual(['var(--clay)']);
  });
});
