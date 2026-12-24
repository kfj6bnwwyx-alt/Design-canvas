import { describe, expect, it } from 'vitest';
import type { DirectAnswer } from '../shared/directSwap.ts';
import type { Edit, ElementEdit } from '../shared/edit.ts';
import {
  asOnPage,
  directRow,
  isPutBack,
  isWritten,
  type Look,
  lookKey,
  mayBeDirect,
  refusedText,
  whyBlocked,
} from './directSwaps.ts';
import type { TrackedEdit } from './edits.ts';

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

it('tells what the canvas wrote, and put back, from what Claude did', () => {
  const sent = (status: Edit['status'], note?: string, reason?: string) =>
    ({ ...edit(), status, note, reason }) as Edit;
  const wrote = 'Written by the canvas: a.html:1 p-4 → p-6';
  expect(isWritten(sent('applied', wrote))).toBe(true);
  expect(isWritten(sent('applied', 'src/Card.tsx:12'))).toBe(false);
  expect(isPutBack(sent('failed', wrote, 'padding. Put back by the canvas: a.html:1 p-6 → p-4'))).toBe(true);
  expect(isPutBack(sent('failed', wrote, 'padding. Still in the source, not put back: it changed.'))).toBe(false);
  expect(isPutBack(sent('failed', undefined, 'Put back by the canvas: a.html:1'))).toBe(false);
});
