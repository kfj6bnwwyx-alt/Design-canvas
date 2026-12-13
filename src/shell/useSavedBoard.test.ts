// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Board, defaultBoard } from './board.ts';
import { renderHook } from './testRender.ts';

const store = vi.hoisted(() => ({
  openBoard: vi.fn(),
  saveBoard: vi.fn(),
}));

vi.mock('./boardStore.ts', () => ({
  openBoard: store.openBoard,
  saveBoard: store.saveBoard,
  holdBoard: vi.fn(),
  releaseHeldBoard: vi.fn(),
}));
vi.mock('./useOutsideBoard.ts', () => ({ useOutsideBoard: () => null }));

const { useSavedBoard } = await import('./useSavedBoard.ts');

const landed = (stamp: number) => ({ stamp, fix: null, conflict: null });
const failed = { stamp: null, fix: null, conflict: null };
const settle = () => act(async () => {});

describe('useSavedBoard: a save that did not land', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    store.openBoard.mockResolvedValue({ board: defaultBoard('http://x'), held: false, base: 1 });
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
    store.saveBoard.mockResolvedValue({ stamp: null, fix: null, conflict: 9 });
    const view = await openAndChange();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(store.saveBoard).toHaveBeenCalledTimes(1);
    expect(view.result.current[3]).not.toBeNull();
    view.unmount();
  });
});
