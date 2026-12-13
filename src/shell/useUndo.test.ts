// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { type Snapshot, type UndoApi, useUndo } from './useUndo.ts';

/** Longer than a burst's gaps, and the pause that ends a step is just over it. */
const BETWEEN = 300;
const PAUSE = 401;

const noEdits: Snapshot['edits'] = [];
const noDrafts: Snapshot['drafts'] = {};
const snapshot = (name: string): Snapshot => ({
  board: { frames: [], notes: [], connectors: [], savedAt: 0, name } as unknown as Snapshot['board'],
  edits: noEdits,
  drafts: noDrafts,
});

function setup() {
  const first = snapshot('first');
  let current = first;
  // As the shell does: what undo goes back to becomes the state.
  const restore = vi.fn((to: Snapshot) => {
    current = to;
  });
  const hook = renderHook(() => useUndo(current, restore));
  return {
    first,
    restore,
    undo: () => act(() => hook.result.current.undo()),
    redo: () => act(() => hook.result.current.redo()),
    api: (): UndoApi => hook.result.current,
    /** Change the state, as anything on the canvas might. */
    becomes(name: string) {
      current = snapshot(name);
      hook.rerender();
      return current;
    },
  };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const pointer = (type: string) => act(() => window.dispatchEvent(new Event(type)));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useUndo', () => {
  it("undoes a change that hasn't settled yet, rather than the one before it", () => {
    const h = setup();
    const settled = h.becomes('settled');
    wait(PAUSE);
    const quick = h.becomes('quick');
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(settled, quick);
  });

  it('can undo the very first change at once', () => {
    const h = setup();
    const quick = h.becomes('quick');
    expect(h.api().canUndo).toBe(true);
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(h.first, quick);
  });

  it('takes a burst of changes as one step', () => {
    const h = setup();
    h.becomes('a');
    wait(BETWEEN);
    h.becomes('b');
    wait(BETWEEN);
    const last = h.becomes('c');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(h.first, last);
    expect(h.api().canUndo).toBe(false);
  });

  it('starts a new step after a pause', () => {
    const h = setup();
    const a = h.becomes('a');
    wait(PAUSE);
    const b = h.becomes('b');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenLastCalledWith(a, b);
    h.undo();
    expect(h.restore).toHaveBeenLastCalledWith(h.first, a);
    expect(h.api().canUndo).toBe(false);
  });

  it('waits out a pause in a drag: it ends with the pointer', () => {
    const h = setup();
    pointer('pointerdown');
    h.becomes('moved');
    wait(PAUSE * 3);
    const end = h.becomes('moved further');
    wait(PAUSE * 3);
    pointer('pointerup');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(h.first, end);
  });

  it('ends the step soon after the drag, so what follows is separate', () => {
    const h = setup();
    pointer('pointerdown');
    const dragged = h.becomes('dragged');
    wait(PAUSE);
    pointer('pointerup');
    wait(PAUSE);
    const next = h.becomes('next');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenLastCalledWith(dragged, next);
  });

  it('makes a step of what came before pressing, however quick', () => {
    const h = setup();
    const before = h.becomes('before');
    pointer('pointerdown');
    const during = h.becomes('during');
    pointer('pointerup');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenLastCalledWith(before, during);
  });

  it('a checkpoint ends the step there', () => {
    const h = setup();
    const a = h.becomes('a');
    act(() => h.api().checkpoint());
    const b = h.becomes('b');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenLastCalledWith(a, b);
  });

  it('redoes what was undone, and a new change clears it', () => {
    const h = setup();
    const a = h.becomes('a');
    wait(PAUSE);
    h.undo();
    expect(h.api().canRedo).toBe(true);
    h.redo();
    expect(h.restore).toHaveBeenLastCalledWith(a, h.first);
    h.undo();
    h.becomes('other');
    wait(PAUSE);
    expect(h.api().canRedo).toBe(false);
  });
});

describe('rewrite', () => {
  it('changes the present too, so the state it was rewritten to is no step of its own', () => {
    const first = snapshot('first');
    let current = first;
    const hook = renderHook(() => useUndo(current, () => {}));
    const renamed = snapshot('renamed');
    act(() => hook.result.current.rewrite(() => renamed));
    current = renamed;
    hook.rerender();
    act(() => {
      vi.advanceTimersByTime(PAUSE);
    });
    expect(hook.result.current.canUndo).toBe(false);
  });
});

describe('useUndo: what Claude does', () => {
  it('is one step when it comes a moment apart, though the pause between would have ended a step', () => {
    const h = setup();
    act(() => h.api().claudeCheckpoint());
    h.becomes('card');
    wait(PAUSE + 500);
    act(() => h.api().claudeCheckpoint());
    const note = h.becomes('note');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(h.first, note);
  });

  it("is a step apart from a person's change before it", () => {
    const h = setup();
    const mine = h.becomes('mine');
    act(() => h.api().claudeCheckpoint());
    const card = h.becomes('card');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(mine, card);
  });

  it("is a step of its own once a person's press has come between", () => {
    const h = setup();
    act(() => h.api().claudeCheckpoint());
    const card = h.becomes('card');
    pointer('pointerdown');
    pointer('pointerup');
    act(() => h.api().claudeCheckpoint());
    h.becomes('note');
    wait(PAUSE + 3000);
    h.undo();
    expect(h.restore).toHaveBeenCalledOnce();
    expect(h.restore.mock.calls[0]?.[0]).toBe(card);
  });

  it("is a step apart from what a person's key does while its window is open", () => {
    const h = setup();
    act(() => h.api().claudeCheckpoint());
    const card = h.becomes('card');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    });
    const mine = h.becomes('deleted');
    wait(PAUSE);
    h.undo();
    expect(h.restore).toHaveBeenCalledExactlyOnceWith(card, mine);
  });
});
