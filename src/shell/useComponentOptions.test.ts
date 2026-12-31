// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AskRequest, Turn } from '../shared/claude.ts';
import type { ExploreDoors } from './exploreRun.ts';
import { renderHook } from './testRender.ts';
import { useComponentOptions } from './useComponentOptions.ts';
import type { SheetShown } from './useComponentSheet.ts';

const A = { id: 'a#A', name: 'A', file: 'a' };
let then: ((how: SheetShown) => void) | undefined;
let whole: boolean;
beforeEach(() => {
  then = undefined;
  whole = false;
});

function setup(making: string | null = null, settled = async () => {}) {
  const state = { turns: [] as Turn[] };
  const plan = { title: 'A sheet', path: '/.canvas-sheet/A.html', cells: 1, names: ['A/default'], left: 0, out: 0 };
  const doors = {
    way: async () => ({ way: 'page' as const, why: null }),
    plan: async () => ({ ...plan, missing: whole ? 0 : 1, broken: null, paged: whole, newFolder: false, why: null }),
    frames: () => [],
    addScreen: vi.fn(),
    reveal: vi.fn(),
    ask: vi.fn(async (_: AskRequest) => true),
    noClaude: () => null,
    selected: () => null,
    drawn: async () => {},
  } satisfies ExploreDoors;
  const show = vi.fn((_: unknown, next?: (how: SheetShown) => void) => {
    then = next;
  });
  const view = renderHook(() => useComponentOptions({ ...state, doors, sheet: { making, settled, show } }));
  const press = () => act(async () => view.result.current.explore(A, { what: 'x', count: 2 }));
  return { view, state, doors, show, press, now: () => view.result.current };
}

it('has the sheet made first, and then asks for the options without being pressed again', async () => {
  const { press, show, doors, now } = setup();
  await press();
  expect(show).toHaveBeenCalledWith(A, expect.any(Function));
  expect(now().busy).toBe(true);
  // One press, one run.
  await press();
  expect(show).toHaveBeenCalledTimes(1);
  whole = true;
  await act(async () => then?.('shown'));
  expect(doors.ask).toHaveBeenCalledTimes(1);
  expect(doors.ask.mock.calls[0][0].component?.key).toMatch(/^options-/);
  expect([now().busy, now().notice]).toEqual([false, null]);
});

it('draws none where the sheet didn’t come, and says so', async () => {
  const { press, doors, now } = setup();
  await press();
  await act(async () => then?.('failed'));
  expect(now().notice).toBe('No options of A were drawn: its sheet isn’t whole.');
  await press();
  // It said it was shown, and lacks an example all the same.
  await act(async () => then?.('shown'));
  expect(now().notice).toBe('No options of A were drawn: its sheet isn’t whole.');
  // The person went elsewhere before anything was asked: a change of mind.
  await press();
  await act(async () => then?.('left'));
  expect([now().busy, now().notice]).toEqual([false, null]);
  expect(doors.ask).not.toHaveBeenCalled();
});

it('follows a sheet that is being made, and says so where that is another’s', async () => {
  const { press, show, doors, now } = setup('B sheet');
  await press();
  expect(show).toHaveBeenCalledTimes(1);
  expect([now().busy, now().notice, doors.ask.mock.calls.length]).toEqual([true, null, 0]);
  await act(async () => then?.('busy'));
  expect(now().busy).toBe(false);
  expect(now().notice).toBe('Claude is making the B sheet. Explore options again once it’s there.');
  // Its own: the options come after it.
  whole = true;
  await press();
  await act(async () => then?.('shown'));
  expect(doors.ask).toHaveBeenCalledTimes(1);
});

it('waits for a sheet that is only just being put on the board, and then draws options of it', async () => {
  whole = true;
  let go = () => {};
  const { doors, now } = setup(null, () => new Promise<void>((resolve) => (go = resolve)));
  await act(async () => void now().explore(A, { what: 'x', count: 2 }));
  expect([now().busy, doors.ask.mock.calls.length]).toEqual([true, 0]);
  await act(async () => go());
  expect(doors.ask).toHaveBeenCalledTimes(1);
  expect([now().busy, now().notice]).toEqual([false, null]);
});

it('never waits for good: a sheet of another that is being made is said', async () => {
  const { press, doors, now } = setup();
  await press();
  await act(async () => then?.('busy'));
  expect([now().busy, now().notice]).toEqual([
    false,
    'Claude is making another sheet. Explore options again once it’s there.',
  ]);
  expect(doors.ask).not.toHaveBeenCalled();
});

it('says that they are being drawn for as long as the run goes, and asks for no more meanwhile', async () => {
  whole = true;
  const { press, doors, now, view, state } = setup();
  await press();
  const making = doors.ask.mock.calls[0][0].component?.key;
  state.turns = [{ id: 't', prompt: 'x', parts: [], making, status: 'running' }];
  view.rerender();
  expect(now().drawing).toBe(true);
  await press();
  expect(doors.ask).toHaveBeenCalledTimes(1);
  state.turns = [{ ...state.turns[0], status: 'done' }];
  view.rerender();
  expect(now().drawing).toBe(false);
});
