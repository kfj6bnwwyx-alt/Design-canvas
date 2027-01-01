// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { saveFits } from './fitStore.ts';
import { nudges } from './nudges.ts';
import { NUDGE } from './screenWatch.ts';
import { snapshotStore } from './snapshotStore.ts';
import { givePageKey } from './testPage.ts';
import { renderHook } from './testRender.ts';
import { useFrameSizes } from './useFrameSizes.ts';

const frames: FrameModel[] = [{ id: 'a', path: '/modal', device: 'Laptop', x: 0, y: 0 }];

describe('useFrameSizes', () => {
  it('draws a screen as tall as its device while a dialog is open over its page, but lays out by the page', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800 }));
    expect(result.current.sizes.a.height).toBe(300);
    expect(result.current.pageSizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({});
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800, layer: true }));
    expect(result.current.sizes.a.height).toBe(800);
    expect(result.current.pageSizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({ a: true });
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800 }));
    expect(result.current.sizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({});
  });

  it('draws a screen showing its last-seen snapshot at its page height, and as tall as the device again when the live page is back', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800, layer: true }));
    expect(result.current.sizes.a.height).toBe(800);
    act(() => snapshotStore.setShowing('a', true));
    expect(result.current.sizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({});
    act(() => snapshotStore.setShowing('a', false));
    expect(result.current.sizes.a.height).toBe(800);
  });

  it("makes a page's window taller than its screen for a moment, without changing the screen, and follows a page that stays put", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    const measured = (height: number, viewport: number) =>
      act(() => result.current.pageMeasured('a', { height, viewport }));
    measured(1200, 800);
    expect(result.current.sizes.a.height).toBe(1200);
    measured(1200, 1200);
    expect(nudges.get('a')).toBe(0);
    act(() => vi.advanceTimersByTime(1300));
    expect(nudges.get('a')).toBe(NUDGE);
    // The page doesn't move with a taller window: the screen is as it was all the while.
    measured(1200, 1200 + NUDGE);
    expect(result.current.sizes.a.height).toBe(1200);
    act(() => vi.advanceTimersByTime(1600));
    expect(nudges.get('a')).toBe(0);
    expect(result.current.sizes.a.height).toBe(1200);
    expect(result.current.heightSource(frames[0])).toBe('page');
    vi.useRealTimers();
  });

  it('puts the device height on a page whose content moved with the taller window and came back with it', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    const measured = (height: number, viewport: number) =>
      act(() => result.current.pageMeasured('a', { height, viewport }));
    measured(1100, 800);
    measured(1400, 1100);
    // The screen followed it each time, and the page grew by as much each time: it is asked at once.
    expect(nudges.get('a')).toBe(0);
    measured(1700, 1400);
    expect(nudges.get('a')).toBe(NUDGE);
    expect(result.current.sizes.a.height).toBe(1700);
    // Its content moved with the taller window, the window goes back, and the content goes back with it.
    measured(2128, 1700 + NUDGE);
    expect(nudges.get('a')).toBe(0);
    measured(2000, 1700);
    expect(result.current.heightSource(frames[0])).toBe('window');
    expect(result.current.sizes.a).toBeUndefined();
    vi.useRealTimers();
  });
});

describe('heights measured before this load', () => {
  const heldAt = 2416;
  const measuredOn = (path: string) => ({ version: 1, fits: { a: { path, height: heldAt } } });
  let answer: (body: unknown) => Promise<void>;

  beforeEach(() => {
    localStorage.clear();
    givePageKey();
    let respond: (res: unknown) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise((resolve) => (respond = resolve))),
    );
    answer = (body) =>
      act(async () => {
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
        respond({ ok: true, json: async () => body });
      });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** The hook before its board is there, every height it was drawn at since, and the board opening. */
  function loading() {
    let board: FrameModel[] | undefined;
    const drawn: (number | undefined)[] = [];
    const { rerender } = renderHook(() => {
      const api = useFrameSizes('http://app.test', board, () => {});
      useEffect(() => void drawn.push(api.sizes.a?.height));
      return api;
    });
    const show = (path: string) => {
      board = [{ ...frames[0], path }];
      rerender();
    };
    return { drawn, show };
  }

  it("never draws a screen at another page's height, whichever comes first, the project's heights or the board", async () => {
    const heightsFirst = loading();
    await answer(measuredOn('/tall'));
    heightsFirst.show('/modal');
    expect(heightsFirst.drawn).not.toContain(heldAt);
    const boardFirst = loading();
    boardFirst.show('/modal');
    await answer(measuredOn('/tall'));
    expect(boardFirst.drawn).not.toContain(heldAt);
  });

  it("nor at another page's height that this browser kept", () => {
    saveFits('http://app.test', measuredOn('/tall').fits);
    const { drawn, show } = loading();
    show('/modal');
    expect(drawn).not.toContain(heldAt);
  });

  it('draws it at the height of its own page from the first, and keeps that as it goes to another until that is measured', async () => {
    const { drawn, show } = loading();
    await answer(measuredOn('/modal#top'));
    drawn.length = 0;
    show('/modal');
    expect(drawn[0]).toBe(heldAt);
    show('/next');
    expect(drawn.at(-1)).toBe(heldAt);
  });
});
