// An edit that adds a token (docs/plan-controls-step-4.md), through everything that holds edits.
import { describe, expect, it, vi } from 'vitest';
import { ctx, el, same } from '../model/editFixtures.ts';
import { recordChange, type TrackedEdit } from '../model/edits.ts';
import { mergeEdits } from '../model/editsMerge.ts';
import { EDITS_VERSION, parseSavedEdits } from '../model/savedEditsParse.ts';
import type { SourceLedger } from '../model/sourceLedger.ts';
import { recordToken, withoutToken } from '../model/tokenEdits.ts';
import { rebaseUndone } from '../model/undoRebase.ts';
import { isEdit } from '../shared/editParse.ts';
import { type EditWork, resetElement } from './editOperations.ts';
import { tokenRows } from './tokenRows.ts';

const VALUE = 'oklch(0.72 0.11 75)';
const added = { name: '--clay', from: '', to: VALUE, added: true } as const;
const one = ctx();
const token = (list: TrackedEdit[] = [], change: Parameters<typeof recordToken>[1] = added) =>
  recordToken(list, change, one);

/** A field given `var(--clay)`, beside a change of its own to the gap. */
const used = (list: TrackedEdit[]) => {
  const fill = recordChange(
    list,
    el('a'),
    'background-color',
    same('#fff', 'var(--clay)'),
    { from: '#fff', to: 'var(--clay)', token: '--clay' },
    one,
  );
  return recordChange(fill, el('a'), 'gap', same('8px', '12px'), same('8px', '12px'), one);
};

const props = (list: TrackedEdit[]) => list.map((t) => t.edit.changes.map((c) => c.prop));

describe('recording a token the project has not got', () => {
  it('is an edit with no value before it', () => {
    const [t] = token();
    expect(t.edit.token).toEqual({ name: '--clay', added: true });
    expect(t.edit.changes).toEqual([{ prop: '--clay', from: '', to: VALUE }]);
    expect(isEdit(t.edit)).toBe(true);
  });

  it('stays one as its value changes, and after it verified is an ordinary edit from the value given', () => {
    const first = token();
    const [next] = token(first, { name: '--clay', from: VALUE, to: '#ff0000' });
    expect(next.edit.id).toBe(first[0].edit.id);
    expect(next.edit.token?.added).toBe(true);
    expect(next.edit.changes).toEqual([{ prop: '--clay', from: '', to: '#ff0000' }]);
    const [after] = token(first, { name: '--clay', from: VALUE, to: '#ff0000', restart: true });
    expect(after.edit.token?.added).toBeUndefined();
    expect(after.edit.changes).toEqual([{ prop: '--clay', from: VALUE, to: '#ff0000' }]);
  });

  it.each([
    ['an empty from without added', { added: undefined }, ''],
    ['a from with added', {}, '#fff'],
    ['a theme', { selector: '.dark' }, ''],
    ['a media query', { media: ['(min-width: 1px)'] }, ''],
    ['a computed value', { computed: '#fff' }, ''],
    ['added as anything but true', { added: 'yes' }, ''],
  ])('is refused with %s', (_what, more, from) => {
    const [t] = token();
    const bad = { ...t.edit, token: { ...t.edit.token, ...more }, changes: [{ prop: '--clay', from, to: VALUE }] };
    expect(isEdit(JSON.parse(JSON.stringify(bad)))).toBe(false);
  });

  it('comes back from what was saved, and two browsers adding one name end with one edit', () => {
    const list = token();
    expect(parseSavedEdits(JSON.parse(JSON.stringify({ version: EDITS_VERSION, edits: list })))).toEqual(list);
    const theirs = recordToken([], { ...added, to: '#000000' }, ctx());
    expect(mergeEdits([], list, theirs)).toHaveLength(1);
  });

  it('is listed with the colours as added, with nothing for what it was', () => {
    const [row] = tokenRows([], token());
    expect(row).toMatchObject({ name: '--clay', value: VALUE, original: '', group: 'colors', added: true });
  });

  it('is still added while the page declares it and the edit is not verified', () => {
    const [row] = tokenRows([{ name: '--clay', value: VALUE }], token());
    expect(row.added).toBe(true);
  });
});

describe('taking a new token back', () => {
  it('takes the changes that use it, and a token that points at it, and keeps the rest', () => {
    const list = token(used(token()), { name: '--brand', from: '#111111', to: 'var(--clay)' });
    const left = withoutToken(list, '--clay');
    expect(props(left)).toEqual([['gap']]);
    expect(Object.keys(left[0].values)).toEqual(['gap|']);
  });

  it('takes a chain of new tokens, and what was given the last of them', () => {
    const b = token(token(), { name: '--b', from: '', to: 'var(--clay)', added: true });
    const c = token(b, { name: '--c', from: '', to: 'var(--b)', added: true });
    const fill = recordChange(
      c,
      el('a'),
      'background-color',
      same('#fff', 'var(--c)'),
      { from: '#fff', to: 'var(--c)', token: '--c' },
      one,
    );
    expect(withoutToken(fill, '--clay')).toEqual([]);
    const [row] = tokenRows([], fill);
    expect(row).toMatchObject({ name: '--clay', uses: 1, pointedBy: 2 });
  });

  it('keeps the uses of a token the project has that was only pointed at the new one', () => {
    const list = used(token(token(), { name: '--brand', from: '#111111', to: 'var(--clay)' }));
    const more = recordChange(
      list,
      el('b'),
      'color',
      same('#000', 'var(--brand)'),
      { from: '#000', to: 'var(--brand)', token: '--brand' },
      one,
    );
    expect(props(withoutToken(more, '--clay'))).toEqual([['gap'], ['color']]);
  });

  it('leaves the list itself where nothing of it is there', () => {
    const list = used([]);
    expect(withoutToken(list, '--other')).toBe(list);
  });

  const resetting = (list: TrackedEdit[], verified: boolean) => {
    const latest = { current: list };
    const previews = { resetIn: vi.fn(), restorePreview: vi.fn() };
    const work = {
      latest,
      changeEdits: (edit: (l: TrackedEdit[]) => TrackedEdit[]) => {
        latest.current = edit(latest.current);
      },
      previews,
      context: { verified: () => verified },
    } as unknown as EditWork;
    resetElement(work, 'token:--clay');
    return props(latest.current);
  };

  it('is what discarding its edit does, until it is verified', () => {
    expect(resetting(used(token()), false)).toEqual([['gap']]);
    // Verified, it is in the source: discarding the record takes nothing from the fields.
    expect(resetting(used(token()), true)).toEqual([['background-color', 'gap']]);
  });
});

describe('undo past a new token that is in the source', () => {
  const inSource = (list: TrackedEdit[]) => (t: TrackedEdit) => list.includes(t);

  it('keeps the edit as it was, and puts the field back', () => {
    const source = used(token());
    const back = rebaseUndone([], source, inSource(source));
    expect(back[0]).toBe(source[0]);
    expect(back[0].putBack).toBeUndefined();
    expect(back[1].putBack).toBe(true);
    for (const t of back) expect(isEdit(t.edit)).toBe(true);
  });

  it('keeps it when the step before had another value, as a change from what the source holds', () => {
    const before = token();
    const source = token(before, { name: '--clay', from: '', to: '#ff0000' });
    const [back] = rebaseUndone(before, source, inSource(source));
    expect(back.edit.token?.added).toBeUndefined();
    expect(back.edit.changes).toEqual([{ prop: '--clay', from: '#ff0000', to: VALUE }]);
    expect(isEdit(back.edit)).toBe(true);
  });

  it('never asks to take it out, once it was verified and changed again', () => {
    const ledger: SourceLedger = new Map();
    const source = token();
    rebaseUndone([], source, inSource(source), ledger);
    const changed = token(source, { name: '--clay', from: VALUE, to: '#ff0000', restart: true });
    const out = rebaseUndone([], changed, inSource(changed), ledger);
    expect(out).toEqual(changed);
  });
});
