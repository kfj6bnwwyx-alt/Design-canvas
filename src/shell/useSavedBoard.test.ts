// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Board, defaultBoard } from '../model/board.ts';
import { renderHook } from './testRender.ts';

const store = vi.hoisted(() => ({
  openBoard: vi.fn(),
  saveBoard: vi.fn(),
  fetchSaved: vi.fn(),
}));

vi.mock('./boardStore.ts', () => ({
  openBoard: store.openBoard,
  saveBoard: store.saveBoard,
  fetchSaved: store.fetchSaved,
  holdBoard: vi.fn(),
  releaseHeldBoard: vi.fn(),
}));
vi.mock('./useOutsideBoard.ts', () => ({ useOutsideBoard: () => null }));

const { useSavedBoard } = await import('./useSavedBoard.ts');

const landed = (stamp: number) => ({ stamp, fix: null, conflict: null, held: false });
const failed = { stamp: null, fix: null, conflict: null, held: true };
const settle = () => act(async () => {});

describe('useSavedBoard: a save that did not land', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const opened = defaultBoard('http://x');
    store.openBoard.mockResolvedValue({ board: opened, held: false, base: 1, saved: opened });
    // Nothing newer can be read: a refused save is the person's to settle.
    store.fetchSaved.mockResolvedValue({ board: null, savedAt: null, savedBy: null });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  async function openAndChange() {
    const view = renderHook(() => useSavedBoard('http://x', 'p'));
    await settle();
    const changed: Board = { ...(view.result.current[0] as Board), frames: [] };
    act(() => view.result.current[1]({ ...changed, notes: [{ id: 'n', x: 1, y: 2, runs: [] }] }));
    return view;
  }

  it('is sent again by itself, with no further change to the board', async () => {
    store.saveBoard.mockResolvedValueOnce(failed).mockResolvedValue(landed(2));
    const view = await openAndChange();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(store.saveBoard).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });
    // The wait is over; the board is sent after the usual short pause.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(store.saveBoard).toHaveBeenCalledTimes(2);
    // It landed: nothing more is sent.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(store.saveBoard).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it('is not sent again by itself when a newer board on disk held it back: the person chooses', async () => {
    store.saveBoard.mockResolvedValue({ stamp: null, fix: null, conflict: 9, held: false });
    const view = await openAndChange();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(store.saveBoard).toHaveBeenCalledTimes(1);
    expect(view.result.current[3]).not.toBeNull();
    view.unmount();
  });

  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  /** The wait for a failed save is over (that's one render), and the board is then sent after the usual short pause. */
  const retryAfter = async (ms: number) => {
    await wait(ms + 100);
    await wait(400);
  };

  it('says nothing for one failed save, then says the board is not being saved from the second, until one lands', async () => {
    store.saveBoard.mockResolvedValueOnce(failed).mockResolvedValueOnce(failed).mockResolvedValue(landed(2));
    const view = await openAndChange();
    await wait(400);
    expect(store.saveBoard).toHaveBeenCalledTimes(1);
    expect(view.result.current[5]).toBeNull();
    await retryAfter(2000);
    expect(store.saveBoard).toHaveBeenCalledTimes(2);
    expect(view.result.current[5]).toContain("isn't being saved to the project");
    expect(view.result.current[5]).toContain('kept in this browser');
    await retryAfter(4000);
    expect(store.saveBoard).toHaveBeenCalledTimes(3);
    expect(view.result.current[5]).toBeNull();
    view.unmount();
  });

  it('does not say the board is kept in the browser when storage would not take it', async () => {
    store.saveBoard.mockResolvedValue({ ...failed, held: false });
    const view = await openAndChange();
    await wait(400);
    await retryAfter(2000);
    expect(store.saveBoard).toHaveBeenCalledTimes(2);
    expect(view.result.current[5]).not.toContain('kept in this browser');
    view.unmount();
  });

  it('stops saying it once a newer board on disk asks the person to choose', async () => {
    store.saveBoard.mockResolvedValueOnce(failed).mockResolvedValueOnce(failed).mockResolvedValue({
      stamp: null,
      fix: null,
      conflict: 9,
      held: false,
    });
    const view = await openAndChange();
    await wait(400);
    await retryAfter(2000);
    expect(view.result.current[5]).not.toBeNull();
    await retryAfter(4000);
    expect(view.result.current[3]).not.toBeNull();
    expect(view.result.current[5]).toBeNull();
    view.unmount();
  });
});

describe('useSavedBoard: a save held back by a newer board', () => {
  const opened = defaultBoard('http://x');
  const note = (id: string) => ({ id, x: 1, y: 2, runs: [] });
  const theirs = (board: Board, savedAt = 5) => ({ board, savedAt, savedBy: 'other' });
  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });

  beforeEach(() => {
    vi.useFakeTimers();
    store.openBoard.mockResolvedValue({ board: opened, held: false, base: 1, saved: opened });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  async function changed(change: (b: Board) => Board) {
    const view = renderHook(() => useSavedBoard('http://x', 'p'));
    await settle();
    act(() => view.result.current[1](change(view.result.current[0] as Board)));
    return view;
  }

  it('merges the other save in and sends the merged board on its stamp, with a line saying so', async () => {
    store.saveBoard
      .mockResolvedValueOnce({ stamp: null, fix: null, conflict: 5, held: false })
      .mockResolvedValue(landed(6));
    store.fetchSaved.mockResolvedValue(theirs({ ...opened, notes: [note('theirs')] }));
    const view = await changed((b) => ({ ...b, frames: [{ ...b.frames[0], x: 40 }] }));
    await wait(400);
    await wait(400);
    const [, , , conflict, adopted, , merged] = view.result.current;
    expect(conflict).toBeNull();
    expect(merged?.text).toContain('were added');
    expect(adopted?.carriedFrom?.notes).toEqual([]);
    expect(adopted?.board.notes.map((n) => n.id)).toEqual(['theirs']);
    expect(store.saveBoard).toHaveBeenCalledTimes(2);
    const [, , sent, stamp] = store.saveBoard.mock.calls[1];
    expect([sent.frames[0].x, sent.notes.length, stamp]).toEqual([40, 1, 5]);
    act(() => merged?.dismiss());
    expect(view.result.current[6]).toBeNull();
    view.unmount();
  });

  it('asks with the number of things that clash, and Keep both saves the board with this tab’s values', async () => {
    store.saveBoard
      .mockResolvedValueOnce({ stamp: null, fix: null, conflict: 5, held: false })
      .mockResolvedValue(landed(6));
    const moved = (x: number): Board => ({ ...opened, frames: [{ ...opened.frames[0], x }] });
    store.fetchSaved.mockResolvedValue(theirs(moved(9)));
    const view = await changed(() => moved(40));
    await wait(400);
    const conflict = view.result.current[3];
    expect(conflict?.things).toBe(1);
    expect(conflict?.keepBoth).not.toBeNull();
    await act(async () => conflict?.keepBoth?.());
    await wait(400);
    expect(view.result.current[3]).toBeNull();
    expect(store.saveBoard.mock.calls[1][2].frames[0].x).toBe(40);
    view.unmount();
  });

  it('asks after three merged saves in a row were refused', async () => {
    store.saveBoard.mockResolvedValue({ stamp: null, fix: null, conflict: 5, held: false });
    store.fetchSaved.mockResolvedValue(theirs({ ...opened, notes: [note('theirs')] }));
    const view = await changed((b) => ({ ...b, frames: [{ ...b.frames[0], x: 40 }] }));
    for (let i = 0; i < 6; i++) await wait(400);
    expect(store.saveBoard).toHaveBeenCalledTimes(4);
    expect(view.result.current[3]).not.toBeNull();
    view.unmount();
  });
});
