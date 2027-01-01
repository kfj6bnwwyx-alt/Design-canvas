// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Board, defaultBoard } from '../model/board.ts';
import { pageMoved } from '../model/pageMoves.ts';
import { renderHook } from './testRender.ts';
import { type Snapshot, useUndo } from './useUndo.ts';

const base = defaultBoard('http://localhost:3000');
const note = (id: string) => ({ id, x: 0, y: 0, runs: [] });
const at = (path: string, notes: string[] = []): Snapshot => ({
  board: { ...base, frames: [{ ...base.frames[0], id: 'f1', path }], notes: notes.map(note) } as Board,
  edits: [],
  drafts: {},
});
const noteIds = (s: Snapshot) => s.board.notes.map((n) => n.id);

function start(first: Snapshot) {
  const view = renderHook(() => {
    const [now, set] = useState(first);
    return { now, set, undo: useUndo(now, set) };
  });
  const change = (next: Snapshot) => act(() => view.result.current.set(next));
  const run = (doIt: (h: ReturnType<typeof useUndo>) => void) => act(() => doIt(view.result.current.undo));
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  return { get: () => view.result.current, change, run, wait };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('what Claude does, and what a person does after it', () => {
  /** Claude's note, then a second change a moment later, with `between` in the middle; what one undo leaves. */
  function afterOneUndo(between: (h: ReturnType<typeof useUndo>) => void) {
    const t = start(at('/'));
    t.run((h) => h.claudeCheckpoint());
    t.change(at('/', ['claude']));
    t.wait(500);
    t.run(between);
    t.change(at('/', ['claude', 'mine']));
    t.run((h) => h.undo());
    return noteIds(t.get().now);
  }

  it('is one step while nobody acts', () => {
    expect(afterOneUndo(() => {})).toEqual([]);
  });

  it('is two once a key or a press in a screen’s page was told', () => {
    expect(afterOneUndo((h) => h.personActed())).toEqual(['claude']);
  });
});

describe('a step that changes nothing', () => {
  it('is passed over by undo and redo, and its own marks are kept for a later move of the page', () => {
    const t = start(at('/'));
    t.change(at('/', ['n1']));
    t.wait(500);
    t.change(at('/tall', ['n1']));
    t.wait(500);
    // The page goes home by itself.
    t.change(at('/', ['n1']));
    t.run((h) => h.reshape((s) => pageMoved(s, 'f1', '/tall', '/')));
    t.run((h) => h.undo());
    expect(noteIds(t.get().now)).toEqual([]);
    expect(t.get().undo.canUndo).toBe(false);
    t.run((h) => h.redo());
    expect(noteIds(t.get().now)).toEqual(['n1']);
    expect(t.get().undo.canRedo).toBe(false);
    expect(t.get().undo.canUndo).toBe(true);
  });

  it('still counts when what it changes is out of view', () => {
    const t = start(at('/'));
    const far = at('/');
    t.change({ ...far, board: { ...far.board, notes: [{ ...note('far'), x: 90_000, y: 90_000 }] } as Board });
    t.wait(500);
    t.run((h) => h.undo());
    expect(noteIds(t.get().now)).toEqual([]);
    expect(t.get().undo.canRedo).toBe(true);
  });
});

describe('what a person changes in fields', () => {
  /** Notes stand for the values: each change says what it is of, then lands, as a field's does. */
  async function typed(subjects: string[][]) {
    const t = start(at('/'));
    const ids: string[] = [];
    for (const [i, saying] of subjects.entries()) {
      t.run((h) => {
        for (const subject of saying) h.changing(subject);
      });
      ids.push(`n${i}`);
      t.change(at('/', [...ids]));
      t.wait(100);
      // The next event's.
      await Promise.resolve();
    }
    return t;
  }
  const left = (t: Awaited<ReturnType<typeof typed>>, press: 'undo' | 'redo') => {
    t.run((h) => h[press]());
    return noteIds(t.get().now);
  };

  it('is one step for one thing changed again and again', async () => {
    expect(left(await typed([['a width'], ['a width'], ['a width']]), 'undo')).toEqual([]);
  });

  it('is two steps for two things, however quick, undone and redone one at a time', async () => {
    const t = await typed([['a width'], ['a height']]);
    expect(left(t, 'undo')).toEqual(['n0']);
    expect(left(t, 'undo')).toEqual([]);
    expect(left(t, 'redo')).toEqual(['n0']);
    expect(left(t, 'redo')).toEqual(['n0', 'n1']);
  });

  it('goes by the first of what is said at once, for a field that changes two', async () => {
    expect(left(await typed([['a width', 'a style'], ['a width']]), 'undo')).toEqual([]);
  });
});
