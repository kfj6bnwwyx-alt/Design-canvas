import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../shell/useUndo.ts';
import type { Doc, Note } from './board.ts';
import { fixSnapshot, serverFix } from './boardChanges.ts';
import { record, rewrite, startHistory, stepBack, stepForward } from './history.ts';

describe('history', () => {
  it('goes back and forward through what was recorded', () => {
    const h = record(record(startHistory(1), 2), 3);
    expect(stepBack(h).present).toBe(2);
    expect(stepBack(stepBack(h)).present).toBe(1);
    expect(stepForward(stepBack(stepBack(h))).present).toBe(2);
    expect(stepForward(stepForward(stepBack(stepBack(h)))).present).toBe(3);
  });

  it('stays put at either end', () => {
    const h = startHistory(1);
    expect(stepBack(h)).toBe(h);
    expect(stepForward(h)).toBe(h);
  });

  it('forgets what was undone once something new happens', () => {
    const h = record(stepBack(record(startHistory(1), 2)), 3);
    expect(h.future).toEqual([]);
    expect(stepBack(h).present).toBe(1);
  });

  it('keeps a limited number of steps', () => {
    let h = startHistory(0);
    for (let i = 1; i <= 150; i++) h = record(h, i);
    expect(h.past).toHaveLength(100);
    expect(h.past[0]).toBe(50);
  });
});

describe('rewrite', () => {
  it('changes every step, past, present and future, so undo never brings back what no longer exists', () => {
    const h = stepBack(record(record(startHistory('a1'), 'a2'), 'a3'));
    const next = rewrite(h, (s) => s.replace('a', 'b'));
    expect(next).toEqual({ past: ['b1'], present: 'b2', future: ['b3'] });
  });
});

describe('what the server kept, in every step of the history', () => {
  const note = (id: string, hiddenFromAI = false) => ({
    id,
    x: 0,
    y: 0,
    runs: [],
    ...(hiddenFromAI && { hiddenFromAI }),
  });
  const frame = { id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 };
  const card = (slug: string, hiddenFromAI = false) => ({
    id: 'd1',
    slug,
    x: 0,
    y: 0,
    width: 360,
    ...(hiddenFromAI && { hiddenFromAI }),
  });
  const board = (notes: Note[], docs: Doc[]): Snapshot => ({
    board: { frames: [frame], notes, connectors: [], docs },
    edits: [],
    drafts: {},
  });

  it('undo never takes back a hide another tab made, nor a rename, while this tab’s own hide still undoes', () => {
    // A note moved, then this tab hid note n2 itself.
    let h = startHistory(board([note('n1'), note('n2')], [card('brief')]));
    h = record(h, board([{ ...note('n1'), x: 50 }, note('n2')], [card('brief')]));
    h = record(h, board([{ ...note('n1'), x: 50 }, note('n2', true)], [card('brief')]));
    // The server kept another tab's hide of d1, and its name brief-v2.
    h = rewrite(
      h,
      fixSnapshot(serverFix({ kept: { hidden: ['d1'], docs: [], notes: [] }, slugs: { d1: 'brief-v2' } })),
    );
    const back = stepBack(h);
    expect(back.present.board.docs?.[0]).toMatchObject({ slug: 'brief-v2', hiddenFromAI: true });
    expect(back.present.board.notes[1].hiddenFromAI).toBeUndefined();
    expect(stepBack(back).present.board.docs?.[0]).toMatchObject({ slug: 'brief-v2', hiddenFromAI: true });
    expect(stepForward(back).present.board.notes[1].hiddenFromAI).toBe(true);
  });
});
