// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import type { SheetDoors } from './sheetRun.ts';
import { givePageKey } from './testPage.ts';
import { renderHook } from './testRender.ts';
import { useComponentSheet } from './useComponentSheet.ts';

vi.mock('./keyedEvents.ts', () => import('./testPage.ts'));

const plan: SheetPlan = {
  title: 'A sheet',
  path: '/.canvas-sheet/A.html',
  cells: 2,
  names: [],
  left: 0,
  missing: 2,
  out: 0,
  broken: null,
  paged: true,
  newFolder: false,
  why: null,
};
const A = { id: 'a#A', name: 'A', file: 'a' };

// The server's events, which no browser is here to hear.
givePageKey();

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => void vi.useRealTimers());

function setup(more: Partial<SheetDoors> = {}) {
  const state = { turns: [] as Turn[], showing: true, open: A.id as string | null, missing: 2, newFolder: false };
  const doors = {
    way: vi.fn(async () => ({ way: 'page' as const, why: null })),
    plan: vi.fn(async () => ({ ...plan, missing: state.missing, newFolder: state.newFolder })),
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
  // The list has a sheet of its own.
  await change({ open: null });
  expect(doors.plan).toHaveBeenLastCalledWith(null);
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
  expect(doors.addScreen).toHaveBeenCalledWith('/.canvas-sheet/A.html', 'A sheet');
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

it('goes on with one that is being asked for where the view is left, and adds its screen', async () => {
  let post = () => {};
  const { press, change, turn, doors, later, now } = setup({
    ask: vi.fn(() => new Promise<boolean>((resolve) => (post = () => resolve(true)))),
  });
  await later();
  await press();
  await change({ showing: false });
  // Not to be pressed again meanwhile: both would write the same page.
  expect(now().starting).toBe(true);
  await change({ showing: true });
  await press();
  expect(doors.ask).toHaveBeenCalledTimes(1);
  post();
  await later();
  expect([now().starting, now().making]).toEqual([false, 'A sheet']);
  await change({ turns: [turn('done')], missing: 0 });
  expect(doors.addScreen).toHaveBeenCalledOnce();
});

it('looks at the page again once Claude’s run for it is over, whose writes nothing tells of', async () => {
  const { press, change, turn, now, later } = setup();
  await later();
  await press();
  await change({ turns: [turn('done')], missing: 0 });
  expect(now().plan).toMatchObject({ missing: 0 });
});

it('asks again how one can be shown while the app couldn’t be asked, and only then', async () => {
  let can: SheetCan = { way: 'none', why: 'No answer.', again: true };
  const { doors, later, now } = setup({ way: vi.fn(async () => can) });
  await later();
  expect(now().can).toMatchObject({ way: 'none' });
  can = { way: 'page', why: null };
  await later(6000);
  expect(now().can).toEqual(can);
  await later(30_000);
  expect(doors.way).toHaveBeenCalledTimes(2);
});

it('says that the folder is new from when Claude is asked until another sheet is', async () => {
  const { press, change, turn, now, later } = setup();
  await change({ newFolder: true });
  expect(now().newFolder).toBe(false);
  await press();
  expect(now().newFolder).toBe(true);
  await change({ turns: [turn('done')], missing: 0, newFolder: false });
  await later();
  expect(now().newFolder).toBe(true);
  await press();
  expect(now().newFolder).toBe(false);
});

it('tells one that waits while another is started on, or made, how that went, and asks for no second', async () => {
  let answer = () => {};
  const { change, turn, doors, now, later, press } = setup({
    plan: vi.fn(() => new Promise<SheetPlan>((resolve) => (answer = () => resolve(plan)))),
  });
  await later();
  await press();
  const [same, other, idle] = [vi.fn(), vi.fn(), vi.fn()];
  act(() => {
    void now().settled().then(idle);
    now().show(A, same);
    now().show({ id: 'b#B', name: 'B', file: 'b' }, other);
  });
  await later();
  expect([same, other, idle].map((heard) => heard.mock.calls.length)).toEqual([0, 0, 0]);
  answer();
  await later();
  expect(idle).toHaveBeenCalledOnce();
  expect(doors.ask).toHaveBeenCalledOnce();
  // Another component's: it isn't what is being made.
  expect(other.mock.calls).toEqual([['busy']]);
  expect(same).not.toHaveBeenCalled();
  vi.mocked(doors.plan).mockResolvedValue({ ...plan, missing: 0 });
  await change({ turns: [turn('done')], missing: 0 });
  expect(same.mock.calls).toEqual([['shown']]);
});

it('tells what waits for the sheet how it went, once', async () => {
  const { change, turn, now, later } = setup();
  await later();
  const told = vi.fn();
  const press = async () => {
    act(() => now().show(A, told));
    await later();
  };
  await press();
  expect(told).not.toHaveBeenCalled();
  await change({ turns: [turn('done')], missing: 0 });
  expect(told.mock.calls).toEqual([['shown']]);
  // There already.
  await press();
  expect(told.mock.calls).toEqual([['shown'], ['shown']]);
  // Stopped with all of it written: a stop is a stop.
  await change({ missing: 2 });
  await press();
  await change({ turns: [turn('stopped')], missing: 0 });
  expect(told).toHaveBeenLastCalledWith('failed');
  expect(told).toHaveBeenCalledTimes(3);
});
