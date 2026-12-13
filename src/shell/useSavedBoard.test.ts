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

const landed = (stamp: number) => ({ stamp, fix: null, conflict: null, held: false });
const failed = { stamp: null, fix: null, conflict: null, held: true };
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
