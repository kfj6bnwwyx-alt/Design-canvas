// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import type { SheetPlan } from '../shared/componentSheet.ts';
import type { SheetDoors } from './sheetRun.ts';
import { renderHook } from './testRender.ts';
import { useComponentSheet } from './useComponentSheet.ts';

const plan: SheetPlan = {
  title: 'A sheet',
  path: '/canvas-sheet.html?show=A',
  cells: 2,
  left: 0,
  missing: 2,
  why: null,
};
const A = { id: 'a#A', name: 'A', file: 'a' };

// The server's events, which no browser is here to hear.
vi.stubGlobal(
  'EventSource',
  class {
    addEventListener() {}
    removeEventListener() {}
    close() {}
  },
);

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => void vi.useRealTimers());

function setup(more: Partial<SheetDoors> = {}) {
  const state = { turns: [] as Turn[], showing: true, open: A.id as string | null, missing: 2 };
  const doors = {
    way: vi.fn(async () => ({ way: 'page' as const, why: null })),
    plan: vi.fn(async () => ({ ...plan, missing: state.missing })),
    stories: async () => [],
    frames: () => [],
    addStories: vi.fn(),
    addScreen: vi.fn(),
    reveal: vi.fn(),
    ask: vi.fn(async () => true),
    noClaude: () => null,
    ...more,
  } satisfies SheetDoors;
  const view = renderHook(() => useComponentSheet({ on: true, heard: true, ...state, doors }));
  const later = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
  const change = async (now: Partial<typeof state>) => {
    Object.assign(state, now);
    view.rerender();
    await later();
  };
  const press = async (target: typeof A | null = A) => {
    act(() => view.result.current.show(target));
    await later();
  };
  const key = () =>
    (vi.mocked(doors.ask).mock.calls as unknown as [{ sheet: { key: string } }][]).at(-1)?.[0].sheet.key;
  const turn = (status: Turn['status']): Turn => ({ id: 't', prompt: 'x', parts: [], making: key(), status });
  return { view, doors, later, change, press, turn, now: () => view.result.current };
}

it('knows how one can be shown while the view shows, and what the open component’s page has', async () => {
  const { later, now, doors, change } = setup();
  await later();
  expect(now().can).toEqual({ way: 'page', why: null });
  expect(now().plan).toMatchObject({ title: 'A sheet' });
  await change({ open: null });
  expect(now().plan).toBeNull();
  expect(doors.way).toHaveBeenCalledTimes(1);
});

it('adds the screen when Claude’s run for it is over, and not before', async () => {
  const { press, change, turn, doors, now, later } = setup();
  await later();
  await press();
  expect(now().making).toBe('A sheet');
  // One at a time: both would write the same page.
  await press(null);
  expect(doors.ask).toHaveBeenCalledTimes(1);
  await change({ turns: [turn('running')], missing: 0 });
  await later(60_000);
  expect(doors.addScreen).not.toHaveBeenCalled();
  // Done though the view was closed meanwhile.
  await change({ turns: [turn('done')], showing: false });
  expect(doors.addScreen).toHaveBeenCalledWith('/canvas-sheet.html?show=A', 'A sheet');
  expect([now().making, now().notice]).toEqual([null, null]);
});

it('says so when the run wrote nothing, until it’s dismissed or another is asked for', async () => {
  const { press, change, turn, doors, now, later } = setup();
  await later();
  await press();
  await change({ turns: [turn('failed')] });
  expect(now().notice).toContain('Claude wrote none of the A sheet');
  expect(doors.addScreen).not.toHaveBeenCalled();
  act(() => now().dismiss());
  expect(now().notice).toBeNull();
});

it('gives up on a run the server never told of', async () => {
  const { press, now, later } = setup();
  await later();
  await press();
  await later(4000);
  expect(now().making).toBe('A sheet');
  await later(7000);
  expect([now().making, !!now().notice]).toEqual([null, true]);
});

it('asks nothing where the component’s page was left while the project was read', async () => {
  let answer = () => {};
  const { press, change, doors, later, now } = setup({
    way: vi.fn(async () => ({ way: 'page' as const, why: null })),
    plan: vi.fn(() => new Promise<SheetPlan>((resolve) => (answer = () => resolve(plan)))),
  });
  await later();
  await press();
  expect(now().starting).toBe(true);
  await change({ open: null });
  answer();
  await later();
  expect(doors.ask).not.toHaveBeenCalled();
  expect([now().starting, now().making, now().notice]).toEqual([false, null, null]);
});
