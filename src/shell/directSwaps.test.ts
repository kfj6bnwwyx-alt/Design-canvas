import { describe, expect, it } from 'vitest';
import type { TrackedEdit } from '../model/edits.ts';
import type { DirectAnswer } from '../shared/directSwap.ts';
import type { Edit, ElementEdit } from '../shared/edit.ts';
import {
  alikeOf,
  asOnPage,
  directRow,
  isWritten,
  type Look,
  lookKey,
  mayBeDirect,
  refusedText,
  whyBlocked,
  writtenFailure,
} from './directSwaps.ts';

const edit = (from = 'p-4', to = 'p-6', classes = 'card p-4'): ElementEdit => ({
  id: 'e1',
  framework: 'react',
  css: 'tailwind',
  status: 'pending',
  element: { source: null, page: '/', selector: '.card', classes, text: 'Hi', html: `<div class="${classes}">` },
  changes: [{ prop: 'padding-top', from, to }],
});
const tracked = (more: Partial<TrackedEdit> = {}): TrackedEdit => ({
  frameId: 'f1',
  elementId: 'el1',
  group: '',
  edit: edit(),
  values: {},
  ...more,
});
const none = new Set<string>();
const found: DirectAnswer = { found: { file: 'src/ui/Card.tsx', line: 12, swaps: [{ from: 'p-4', to: 'p-6' }] } };
const look = (answer: DirectAnswer, alike = 1, t = tracked()): Look => ({ key: lookKey(t), answer, alike });
const refused = (reason: 'several' | 'none' | 'utility' | 'changed', why = 'so it is', count = 0) => ({
  refused: { reason, why, count },
});

describe('which edits are offered', () => {
  it('is one not sent, or changed since', () => {
    const t = tracked();
    expect(mayBeDirect(t, undefined, none)).toBe(true);
    const before = { ...edit('p-4', 'p-5'), status: 'verified' } as Edit;
    expect(mayBeDirect(t, before, none)).toBe(true);
  });

  it('is none that is with Claude, in the source, or failed', () => {
    const t = tracked();
    for (const status of ['pending', 'applied', 'verified', 'failed'] as const)
      expect(mayBeDirect(t, { ...t.edit, status } as Edit, none)).toBe(false);
    // Changed here since, but Claude still has the one before.
    expect(mayBeDirect(t, { ...edit('p-4', 'p-5'), status: 'pending' }, none)).toBe(false);
  });

  it('is none of a variant, a version not picked yet or not chosen, nor a token', () => {
    expect(mayBeDirect(tracked({ group: 'f2' }), undefined, none)).toBe(false);
    expect(mayBeDirect(tracked({ notChosen: true }), undefined, none)).toBe(false);
    expect(mayBeDirect(tracked(), undefined, new Set(['e1']))).toBe(false);
    const { element: _, ...rest } = edit();
    const token = { ...rest, token: { name: '--brand' } } as Edit;
    expect(mayBeDirect(tracked({ edit: token }), undefined, none)).toBe(false);
  });
});

describe('what a row says', () => {
  it('names the file and line, and how many it changes', () => {
    expect(directRow(tracked(), look(found, 5), null)).toEqual({
      kind: 'offer',
      action: 'Apply directly',
      place: 'Card.tsx:12',
      title: 'Write p-4 → p-6 in src/ui/Card.tsx:12',
      alike: 'changes 5 like it',
      blocked: null,
    });
    expect(directRow(tracked(), look(found), null)).toMatchObject({ alike: null });
  });

  it('offers to put back what undo left', () => {
    const t = tracked({ putBack: true });
    expect(directRow(t, look(found, 1, t), null)).toMatchObject({ action: 'Put back directly' });
  });

  it('says why not, and nothing of an edit that is no class swap', () => {
    expect(directRow(tracked(), look(refused('several', 'more than one place', 3)), null)).toEqual({
      kind: 'refused',
      why: 'Can’t apply directly: more than one place (3 found).',
    });
    expect(refusedText(refused('none'))).toBe('Can’t apply directly: so it is.');
    expect(refusedText(refused('changed'))).toBe('Not written: so it is.');
    expect(directRow(tracked(), look(refused('utility')), null)).toBeNull();
    expect(directRow(tracked({ edit: edit('p-4', 'pt-6') }), undefined, null)).toBeNull();
  });

  it('goes by nothing that was said of another change', () => {
    const t = tracked({ edit: edit('p-4', 'p-8') });
    expect(directRow(t, look(found), null)).toEqual({ kind: 'looking' });
    expect(directRow(t, look(found), 'not now')).toMatchObject({ kind: 'offer', place: null, blocked: 'not now' });
  });

  it('keeps the place while it is blocked', () => {
    expect(directRow(tracked(), look(found), 'not now')).toMatchObject({ place: 'Card.tsx:12', blocked: 'not now' });
  });
});

it('is blocked while nothing could check it, or an agent works', () => {
  const fine = { appUp: true, shown: 'live', working: false, agent: 'Codex' } as const;
  expect(whyBlocked(fine)).toBeNull();
  expect(whyBlocked({ ...fine, appUp: false })).toMatch(/app isn't running/);
  expect(whyBlocked({ ...fine, shown: 'snapshot' })).toMatch(/last-seen copy/);
  expect(whyBlocked({ ...fine, shown: 'nowhere' })).toMatch(/No screen/);
  expect(whyBlocked({ ...fine, working: true })).toMatch(/^Codex is working/);
});

it('looks for the classes the page has now, by the same selector', () => {
  const now = asOnPage(edit(), { classes: 'card p-6', text: 'Hey', html: '<div class="card p-6">', similar: 2 });
  expect(now.element).toMatchObject({ classes: 'card p-6', text: 'Hey', similar: 2, selector: '.card' });
});

it('counts what the tag it writes to puts on the page, and what reads alike where the page says no such tag', () => {
  const el = { similar: 5, source: 'src/ui/Card.tsx:12:3', fromSource: 2 };
  expect(alikeOf(el, found)).toBe(2);
  expect(alikeOf({ ...el, source: 'src/ui/Card.tsx:40:3' }, found)).toBe(5);
  expect(alikeOf({ similar: 5 }, found)).toBe(5);
  expect(alikeOf(el, refused('several'))).toBe(5);
});

it('asks the source with where the page says the element is written now, and nothing it said before', () => {
  const el = { classes: 'card p-4', text: '', html: '<div>', similar: 1 };
  const before = edit();
  before.element.source = 'src/Old.tsx:1:1';
  before.element.sourceWithin = 'src/Old.tsx:1:1';
  expect(asOnPage(before, { ...el, source: 'src/New.tsx:2:3' }).element).toMatchObject({ source: 'src/New.tsx:2:3' });
  const none = asOnPage(before, { ...el, source: '../x.tsx:2:3' }).element;
  expect([none?.source, none?.sourceWithin]).toEqual([null, undefined]);
});

it('tells what the canvas wrote from what Claude did', () => {
  const sent = (status: Edit['status'], note?: string, reason?: string) =>
    ({ ...edit(), status, note, reason }) as Edit;
  const wrote = 'Written by the canvas: a.html:1 p-4 → p-6';
  expect(isWritten(sent('applied', wrote))).toBe(true);
  expect(isWritten(sent('applied', 'src/Card.tsx:12'))).toBe(false);
});

describe('what a row says of a write the page did not show', () => {
  const wrote = 'Written by the canvas: a.html:1 p-4 → p-6';
  const failed = (reason?: string, note = wrote) => ({ ...edit(), status: 'failed', note, reason }) as Edit;
  const measured = 'padding-top: wanted 28px, got 0px';
  const reloaded = `${measured} (the page was reloaded after the apply and still shows this).`;

  it('is the place it was put back at, and apart from it the measurement alone', () => {
    const reason = `${reloaded} Put back by the canvas: index.html:11 pt-7 → pt-6`;
    expect(writtenFailure(failed(reason))).toEqual({
      label: 'Put back',
      words: 'index.html:11 pt-7 → pt-6',
      measured,
      whole: reason,
    });
  });

  it('is that the change is still there, and why, when it was not put back', () => {
    const reason = `${reloaded} Still in the source, not put back: the file changed since the canvas looked at it.`;
    expect(writtenFailure(failed(reason))).toEqual({
      label: 'Still in the source, not put back',
      words: 'the file changed since the canvas looked at it',
      measured,
      whole: reason,
    });
  });

  it('keeps every measurement, and brackets that are part of a value', () => {
    const two = 'color: wanted rgb(0, 0, 0), got rgb(9, 9, 9); padding-top: wanted 28px, got 0px';
    const said = (notes: string) =>
      writtenFailure(failed(`${two}${notes}. Put back by the canvas: a.html:1 p-6 → p-4`));
    expect(said('')?.measured).toBe(two);
    expect(said(' (the page took a hot update) (the page was reloaded)')?.measured).toBe(two);
    expect(said(' in rgb(1, 2, 3)')?.measured).toBe(`${two} in rgb(1, 2, 3)`);
  });

  it('has no measurement where none was made', () => {
    expect(writtenFailure(failed('Put back by the canvas: a.html:1 p-6 → p-4'))?.measured).toBeNull();
  });

  it('is nothing for an edit Claude applied, one not failed, or one not yet put back', () => {
    const back = 'Put back by the canvas: a.html:1 p-6 → p-4';
    expect(writtenFailure(failed(back, 'src/Card.tsx:12'))).toBeNull();
    expect(writtenFailure({ ...failed(back), status: 'applied' })).toBeNull();
    expect(writtenFailure(failed(measured))).toBeNull();
    expect(writtenFailure(undefined)).toBeNull();
  });
});
