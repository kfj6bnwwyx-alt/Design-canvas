// @vitest-environment happy-dom

import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Board, defaultBoard } from '../model/board.ts';
import { boardText } from '../model/boardParse.ts';
import { renderHook } from './testRender.ts';

const hearing = vi.hoisted(() => ({ handler: null as null | ((data: unknown) => void) }));
const answers = vi.hoisted(() => ({ pending: [] as Array<(saved: unknown) => void> }));

vi.mock('./serverEvents.ts', () => ({
  useServerEvent: (event: string, handler: (data: unknown) => void) => {
    if (event === 'board-changed') hearing.handler = handler;
  },
}));
vi.mock('./boardStore.ts', () => ({
  fetchSaved: () => new Promise((resolve) => answers.pending.push(resolve)),
  releaseHeldBoard: () => {},
  PAGE_ID: 'p_me',
}));

const { useOutsideBoard } = await import('./useOutsideBoard.ts');

const boardOf = (name: string) => ({ name }) as unknown as Board;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('useOutsideBoard', () => {
  beforeEach(() => {
    answers.pending = [];
  });

  it('ends on the latest board when the fetches are answered out of order', async () => {
    const taken: Board[] = [];
    const tracked = {
      target: 'x',
      project: null,
      latest: { current: null },
      base: { current: 1 },
      savedText: { current: null },
      queuedText: { current: null },
      setBoard: (b: Board) => taken.push(b),
      ask: () => {},
      baseBoard: { current: null },
      adopt: () => {},
      merge: () => false,
    };
    const hook = renderHook(() => useOutsideBoard(tracked));
    hearing.handler?.({ savedAt: 2 });
    hearing.handler?.({ savedAt: 3 });
    expect(answers.pending).toHaveLength(2);
    answers.pending[1]?.({ board: boardOf('newer'), savedAt: 3, savedBy: null });
    await settle();
    answers.pending[0]?.({ board: boardOf('older'), savedAt: 2, savedBy: null });
    await settle();
    expect(taken.map((b) => (b as unknown as { name: string }).name)).toEqual(['newer']);
    expect(tracked.base.current).toBe(3);
    hook.unmount();
  });

  it('does not take the announcement of its own save', async () => {
    const taken: Board[] = [];
    const tracked = {
      target: 'x',
      project: null,
      latest: { current: null },
      base: { current: 1 },
      savedText: { current: null },
      queuedText: { current: null },
      setBoard: (b: Board) => taken.push(b),
      ask: () => {},
      baseBoard: { current: null },
      adopt: () => {},
      merge: () => false,
    };
    const hook = renderHook(() => useOutsideBoard(tracked));
    hearing.handler?.({ savedAt: 2, savedBy: 'p_me' });
    expect(answers.pending).toHaveLength(0);
    hearing.handler?.({ savedAt: 3, savedBy: 'p_other' });
    expect(answers.pending).toHaveLength(1);
    hook.unmount();
  });

  it('looks for a save it missed when the tab comes back into view, unless its own save is on its way', async () => {
    const taken: Board[] = [];
    const tracked = {
      target: 'x',
      project: null,
      latest: { current: null },
      base: { current: 1 },
      savedText: { current: null as string | null },
      queuedText: { current: null as string | null },
      setBoard: (b: Board) => taken.push(b),
      ask: () => {},
      baseBoard: { current: null },
      adopt: () => {},
      merge: () => false,
    };
    const hook = renderHook(() => useOutsideBoard(tracked));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(answers.pending).toHaveLength(1);
    answers.pending[0]?.({ board: boardOf('missed'), savedAt: 4, savedBy: null });
    await settle();
    expect(tracked.base.current).toBe(4);
    expect(taken).toHaveLength(1);
    tracked.queuedText.current = 'on its way';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(answers.pending).toHaveLength(1);
    hook.unmount();
  });

  it('is not asked over its own save that landed while its look was out', async () => {
    const mine = defaultBoard('http://localhost:3000');
    const asked = vi.fn();
    const taken: Board[] = [];
    const tracked = {
      target: 'x',
      project: null,
      latest: { current: mine },
      base: { current: 1 },
      savedText: { current: 'before' as string | null },
      queuedText: { current: 'before' as string | null },
      setBoard: (b: Board) => taken.push(b),
      ask: asked,
      baseBoard: { current: null },
      adopt: () => {},
      merge: () => false,
    };
    const hook = renderHook(() => useOutsideBoard(tracked));
    document.dispatchEvent(new Event('visibilitychange'));
    // The save goes out after the look did, so what is queued now differs from what is saved.
    tracked.queuedText.current = 'on its way';
    answers.pending[0]?.({ board: boardOf('mine'), savedAt: 2, savedBy: 'p_me' });
    await settle();
    expect(asked).not.toHaveBeenCalled();
    expect(taken).toHaveLength(0);
    hook.unmount();
  });

  it("says which board another tab's save replaced, and nothing for a change from outside", async () => {
    const mine = defaultBoard('http://localhost:3000');
    const adopt = vi.fn();
    const tracked = {
      target: 'x',
      project: null,
      latest: { current: mine },
      base: { current: 1 },
      savedText: { current: boardText(mine) },
      queuedText: { current: boardText(mine) },
      setBoard: () => {},
      ask: () => {},
      baseBoard: { current: null },
      adopt,
      merge: () => false,
    };
    const hook = renderHook(() => useOutsideBoard(tracked));
    const theirs = { ...mine, notes: [] };
    await act(async () => {
      hearing.handler?.({ savedAt: 2, savedBy: 'p_other' });
      answers.pending[0]?.({ board: theirs, savedAt: 2, byTabs: true });
      await settle();
    });
    expect(adopt).toHaveBeenLastCalledWith(theirs, mine);
    await act(async () => {
      // Announced by a tab, but a pull this one missed came before it: the server says so.
      hearing.handler?.({ savedAt: 3, savedBy: 'p_other' });
      answers.pending[1]?.({ board: theirs, savedAt: 3, byTabs: false });
      await settle();
    });
    expect(adopt).toHaveBeenLastCalledWith(theirs, null);
    hook.unmount();
  });
});
