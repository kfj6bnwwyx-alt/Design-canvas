import { describe, expect, it } from 'vitest';
import { keepSavedHidden } from './savedBoardKeep.ts';

const doc = (id: string, slug: string, hidden = false) => ({
  id,
  slug,
  x: 0,
  y: 0,
  ...(hidden && { hiddenFromAI: true }),
});
const note = (id: string, hidden = false) => ({ id, x: 0, y: 0, runs: [], ...(hidden && { hiddenFromAI: true }) });
const saved = {
  savedAt: 5,
  docs: [doc('d1', 'brief', true), doc('d2', 'open')],
  notes: [note('n1', true), note('n2')],
};

describe('a board sent by a tab that missed the last save', () => {
  it('keeps what the saved board hides, on cards and notes, and says what it kept', () => {
    const sent = { docs: [doc('d1', 'brief'), doc('d2', 'open')], notes: [note('n1'), note('n2')] };
    const { board, kept } = keepSavedHidden(saved, sent, 4);
    expect((board as typeof saved).docs[0]).toMatchObject({ id: 'd1', hiddenFromAI: true });
    expect((board as typeof saved).notes[0]).toMatchObject({ id: 'n1', hiddenFromAI: true });
    expect(kept).toEqual({ hidden: ['d1', 'n1'], docs: [], notes: [], connectors: [] });
  });

  it('puts back a hidden card or note the stale tab took off, so its document stays hidden', () => {
    const sent = { docs: [doc('d2', 'open')], notes: [note('n2')] };
    const { board, kept } = keepSavedHidden(saved, sent, undefined);
    expect((board as typeof saved).docs.map((d) => d.id)).toEqual(['d2', 'd1']);
    expect((board as typeof saved).notes.map((n) => n.id)).toEqual(['n2', 'n1']);
    expect(kept).toEqual({
      hidden: [],
      docs: [doc('d1', 'brief', true)],
      notes: [note('n1', true)],
      connectors: [],
    });
  });

  it('takes an un-hide or a removal from a tab that is up to date, and anything with nothing saved', () => {
    const sent = { docs: [doc('d1', 'brief')], notes: [] };
    expect(keepSavedHidden(saved, sent, 5)).toEqual({ board: sent, kept: null });
    expect(keepSavedHidden(null, sent, 1)).toEqual({ board: sent, kept: null });
    expect(keepSavedHidden({ savedAt: 5, docs: [doc('d1', 'brief')] }, sent, 1)).toEqual({ board: sent, kept: null });
  });
});

describe('what a tab says it un-hid, and the lines of a hidden card', () => {
  const line = (id: string, item: string) => ({ id, from: { item }, to: { x: 5, y: 5 }, arrow: 'end', dash: false });

  it('never un-hides what the tab did not know was hidden, even when it names the card as un-hidden', () => {
    // The tab built on a board where d1 was shown, so it never un-hid anything: it names no one.
    const sent = { docs: [doc('d1', 'brief'), doc('d2', 'open')], notes: [note('n1'), note('n2')] };
    const { board, kept } = keepSavedHidden(saved, sent, 4, []);
    expect((board as typeof saved).docs[0]).toMatchObject({ hiddenFromAI: true });
    expect(kept?.hidden).toEqual(['d1', 'n1']);
  });

  it('lets a stale tab un-hide what it saw hidden and said it un-hid', () => {
    const sent = { docs: [doc('d1', 'brief'), doc('d2', 'open')], notes: [note('n1', true), note('n2')] };
    const { board, kept } = keepSavedHidden(saved, sent, 4, ['d1']);
    expect((board as typeof saved).docs[0]).not.toHaveProperty('hiddenFromAI');
    expect(kept).toBeNull();
  });

  it('does not take the word of a tab for a card that was not hidden', () => {
    const sent = { docs: [doc('d1', 'brief'), doc('d2', 'open')], notes: [note('n1'), note('n2')] };
    const { board } = keepSavedHidden(saved, sent, 4, ['n2']);
    expect((board as typeof saved).docs[0]).toMatchObject({ hiddenFromAI: true });
    expect((board as typeof saved).notes[0]).toMatchObject({ hiddenFromAI: true });
  });

  it('puts back the lines attached to a hidden card it puts back, and says so', () => {
    const withLines = { ...saved, connectors: [line('c1', 'd1'), line('c2', 'd2')] };
    const sent = { docs: [doc('d2', 'open')], notes: [note('n1', true), note('n2')], connectors: [line('c2', 'd2')] };
    const { board, kept } = keepSavedHidden(withLines, sent, 4, []);
    expect((board as { connectors: { id: string }[] }).connectors.map((c) => c.id)).toEqual(['c2', 'c1']);
    expect(kept?.connectors).toEqual([line('c1', 'd1')]);
  });

  it('leaves a line the tab took off by itself off', () => {
    const withLines = { ...saved, connectors: [line('c1', 'd2')] };
    const sent = {
      docs: [doc('d1', 'brief', true), doc('d2', 'open')],
      notes: [note('n1', true), note('n2')],
      connectors: [],
    };
    const { board } = keepSavedHidden(withLines, sent, 4, []);
    expect((board as { connectors: unknown[] }).connectors).toEqual([]);
  });
});
