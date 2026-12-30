// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import type { MatchRead } from '../shared/makeComponent.ts';
import { MovedNotice } from './MovedNotice.tsx';
import { match } from './makeForm.testing.ts';
import type { CheckDoors } from './movedRun.ts';
import { render, renderHook } from './testRender.ts';
import { UNSEEN_FOR, useMovedCheck } from './useMovedCheck.ts';

const A = match('.a', 'Lamp');
const B = match('.b', 'Desk');
const make = {
  key: 'k1',
  name: 'OrderCard',
  varies: [],
  replace: [A, B].map(({ page, selector }) => ({ page, selector })),
};
const turn = (status: Turn['status'], more: Partial<Turn> = {}): Turn => ({
  id: 't1',
  prompt: 'x',
  parts: [],
  making: 'k1',
  status,
  ...more,
});

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
});

function setup() {
  let page: (MatchRead | null)[] = [A, B];
  const state = { turns: [] as Turn[], heard: true, project: 'p' as string | null };
  const doors = {
    now: () => Date.now(),
    read: vi.fn(async () => page),
    has: () => true,
    lastChange: vi.fn((): number | null => 104_000),
    hasCode: () => true,
    wake: async () => {},
    refresh: async () => {},
    inUse: () => false,
    reload: () => {},
  } satisfies CheckDoors;
  const goTo = vi.fn();
  const mount = () => renderHook(() => useMovedCheck({ ...state, doors, goTo }));
  const view = mount();
  const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const say = async (...turns: Turn[]) => {
    state.turns = turns;
    view.rerender();
    await later(0);
  };
  const send = async () => {
    let look: Awaited<ReturnType<typeof view.result.current.look>> | null = null;
    await act(async () => {
      look = await view.result.current.look(make, [{ frameId: 'f', refs: [A, B] }]);
    });
    act(() => look && view.result.current.keep(look));
  };
  return { ...view, mount, state, doors, goTo, later, say, send, now: (reads: typeof page) => (page = reads) };
}

it('says nothing until the run is over, and then what moved', async () => {
  const t = setup();
  await t.send();
  await t.say(turn('running'));
  await t.later(60_000);
  expect(t.result.current.notice).toBeNull();
  await t.say(turn('done'));
  expect(t.result.current.notice).toMatchObject({ name: 'OrderCard', checking: true });
  await t.later(20_000);
  expect(t.result.current.notice).toMatchObject({ name: 'OrderCard', checking: false, got: { same: 2, differ: [] } });
  act(() => t.result.current.dismiss());
  expect(t.result.current.notice).toBeNull();
  t.unmount();
});

it('looks after a run that was stopped or failed too, and says it did not finish', async () => {
  for (const [status, said] of [
    ['stopped', 'stopped'],
    ['failed', 'failed'],
  ] as const) {
    const t = setup();
    await t.send();
    t.doors.lastChange.mockReturnValue(Date.now() + 4000);
    await t.say(turn('running'));
    await t.later(10_000);
    t.now([A, null]);
    await t.say(turn(status));
    await t.later(30_000);
    expect(t.result.current.notice).toMatchObject({ ended: said, got: { same: 1, differ: [{ what: ['not found'] }] } });
    t.unmount();
  }
});

it('looks again as its run starts when it waited behind another, which may have changed the places', async () => {
  const t = setup();
  await t.send();
  await t.say(turn('queued'));
  const now = [A, B].map((m) => ({ ...m, rect: { ...m.rect, height: 70 } }));
  t.now(now);
  await t.say(turn('running'));
  await t.later(10_000);
  await t.say(turn('done'));
  await t.later(20_000);
  expect(t.result.current.notice).toMatchObject({ got: { same: 2, differ: [] } });
  t.unmount();
});

it('says nothing of one taken off the queue before it began', async () => {
  const t = setup();
  await t.send();
  await t.say(turn('queued'));
  await t.say();
  await t.later(30_000);
  expect(t.result.current.notice).toBeNull();
  t.unmount();
});

it('says there was nothing to compare where the code did not change', async () => {
  const t = setup();
  t.doors.lastChange.mockReturnValue(null);
  await t.send();
  await t.say(turn('running'));
  await t.say(turn('done'));
  await t.later(5000);
  expect(t.result.current.notice).toMatchObject({ checking: false, got: null });
  t.unmount();
});

it('is kept for the tab, so one loaded again after the run still looks', async () => {
  const t = setup();
  await t.send();
  await t.say(turn('running'));
  t.unmount();
  t.state.turns = [];
  // The project is known a moment after the tab has loaded.
  t.state.project = null;
  const again = t.mount();
  t.state.project = 'p';
  again.rerender();
  await t.later(UNSEEN_FOR + 100);
  await t.later(20_000);
  expect(again.result.current.notice).toMatchObject({ got: { same: 2 } });
  again.unmount();
});

it('shows the places that look different, each a way to it, and never as nothing moved', () => {
  const row = {
    page: '/orders',
    selector: '.b',
    what: ['height 54px, was 50px'],
    frameId: 'f',
    label: 'Desk',
    now: '.x',
  };
  const got = { same: 1, differ: [row], shifted: 0, unchecked: 0, partly: 0 };
  const goTo = vi.fn();
  const notice = { name: 'OrderCard', checking: false, ended: null, got };
  const { host, rerender, unmount } = render(createElement(MovedNotice, { notice, goTo, dismiss: () => {} }));
  expect(host.textContent).toContain('1 looks different');
  expect(host.textContent).not.toContain('Nothing moved');
  const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Desk'));
  expect(button?.textContent).toContain('height 54px, was 50px');
  act(() => button?.click());
  expect(goTo).toHaveBeenCalledWith(row);
  rerender(
    createElement(MovedNotice, {
      notice: { ...notice, got: { ...got, same: 2, differ: [] } },
      goTo,
      dismiss: () => {},
    }),
  );
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Nothing moved');
  rerender(createElement(MovedNotice, { notice: { ...notice, got: null }, goTo, dismiss: () => {} }));
  expect(host.textContent).toContain('nothing to compare');
  expect(host.textContent).not.toContain('Nothing moved');
  unmount();
});
