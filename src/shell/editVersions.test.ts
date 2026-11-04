import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { needsSending } from './editSending.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { chooseVersion, forkEdits, undecided } from './editVersions.ts';

describe('forkEdits', () => {
  it('forks the shared edits on a page into a variant with new ids', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'f1');
    edits = [...edits, ...forkEdits(edits, '', '/', 'v1', c.idFor, (x, y) => x === y)];
    expect(edits.map((t) => [t.group, t.frameId, t.edit.id])).toEqual([
      ['', 'f1', 'e_tst0_01'],
      ['v1', 'v1', 'e_tst0_02'],
    ]);
    expect(forkEdits(edits, '', '/other', 'v2', c.idFor, (x, y) => x === y)).toEqual([]);
  });
});

describe('choosing a version', () => {
  const eq = (a: string, b: string) => a === b;
  function twoVersions() {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'f1');
    edits = recordChange(
      edits,
      { ...el('a'), id: 'v' },
      'gap',
      same('0px', '8px'),
      same('0px', '8px'),
      c,
      null,
      'v1',
      'v1',
    );
    return edits;
  }

  it('holds back a page with several versions until one is picked', () => {
    const edits = twoVersions();
    const held = undecided(edits, eq);
    expect(held.size).toBe(2);
    expect(needsSending(edits, {}, held)).toEqual([]);
  });

  it('marks the other versions not chosen, and editing one brings it back', () => {
    let edits = chooseVersion(twoVersions(), 'v1', '/', eq);
    expect(edits.map((t) => [t.group, !!t.notChosen])).toEqual([
      ['', true],
      ['v1', false],
    ]);
    expect(undecided(edits, eq).size).toBe(0);
    expect(needsSending(edits, {}).map((t) => t.group)).toEqual(['v1']);
    edits = recordChange(edits, el('a'), 'gap', same('4px', '6px'), same('4px', '6px'), ctx(), null, 'f1');
    expect(edits[0].notChosen).toBeUndefined();
  });
});

describe('review fixes', () => {
  const eq = (a: string, b: string) => a.split('#')[0] === b.split('#')[0];

  it('forks only what the source previews: not edits already in the source, nor ones not chosen', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'f1');
    edits = recordChange(edits, el('b'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'f1');
    edits = [{ ...edits[0], notChosen: true }, edits[1]];
    const applied = (t: TrackedEdit) => t.edit.id === edits[1].edit.id;
    expect(forkEdits(edits, '', '/', 'v1', c.idFor, eq, applied)).toEqual([]);
  });

  it('holds a page again when a not-chosen edit is revived, or a new variant gets edits', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'f1');
    edits = recordChange(
      edits,
      { ...el('a'), id: 'v' },
      'gap',
      same('0px', '8px'),
      same('0px', '8px'),
      c,
      null,
      'v1',
      'v1',
    );
    edits = chooseVersion(edits, 'v1', '/', eq);
    expect(undecided(edits, eq).size).toBe(0);
    const revived = recordChange(edits, el('a'), 'gap', same('4px', '6px'), same('4px', '6px'), c, null, 'f1');
    expect(undecided(revived, eq).size).toBe(2);
    const withW = recordChange(
      edits,
      { ...el('a'), id: 'w' },
      'gap',
      same('0px', '2px'),
      same('0px', '2px'),
      c,
      null,
      'w1',
      'w1',
    );
    expect(undecided(withW, eq).size).toBe(2);
    // Edits already in the source don't count as a version.
    expect(undecided(revived, eq, (t) => t.group === '').size).toBe(0);
  });

  it('leaves edits in the source out of a choice', () => {
    const c = ctx();
    let edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'f1');
    edits = recordChange(
      edits,
      { ...el('a'), id: 'v' },
      'gap',
      same('0px', '8px'),
      same('0px', '8px'),
      c,
      null,
      'v1',
      'v1',
    );
    const chosen = chooseVersion(edits, 'v1', '/', eq, (t) => t.group === '');
    expect(chosen[0].notChosen).toBeUndefined();
  });
});
