// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import type { MatchRead } from '../shared/makeComponent.ts';
import { MovedNotice } from './MovedNotice.tsx';
import { looks, seen } from './makeForm.testing.ts';
import type { CheckDoors } from './movedRun.ts';
import { render, renderHook } from './testRender.ts';
import { type MadeNotice, UNSEEN_FOR, useMovedCheck } from './useMovedCheck.ts';

const A = seen('.a', 'Lamp');
const B = seen('.b', 'Desk');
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
    sizeOf: () => 'Laptop',
    hears: () => 'yes',
    isMade: vi.fn(async (): Promise<boolean | null> => true),
    changedBetween: vi.fn(() => false),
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
  const send = async (what = make) => {
    let look: Awaited<ReturnType<typeof view.result.current.look>> | null = null;
    await act(async () => {
      look = await view.result.current.look(what, [{ frameId: 'f', refs: [A, B] }]);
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
  expect(t.result.current.notices).toEqual([]);
  await t.say(turn('done'));
  expect(t.result.current.notices).toMatchObject([{ name: 'OrderCard', found: null }]);
  await t.later(20_000);
  expect(t.result.current.notices).toMatchObject([
    { name: 'OrderCard', found: { is: 'moved', made: true, moved: { same: 2, differ: [] } } },
  ]);
  act(() => t.result.current.dismiss('k1'));
  expect(t.result.current.notices).toEqual([]);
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
    expect(t.result.current.notices).toMatchObject([
      { ended: said, found: { moved: { same: 1, unchecked: 1, why: { gone: 1 } } } },
    ]);
    t.unmount();
  }
});

it('goes by how the places look as its run starts, when what it waited behind changed them', async () => {
  const t = setup();
  t.doors.lastChange.mockReturnValue(null);
  await t.send();
  await t.say(turn('queued'));
  const now = [A, B].map((m) => ({ ...m, look: looks(m.parts[0].value, [100, 70]) }));
  t.now(now);
  await t.later(5000);
  // The work before it wrote at 103 seconds.
  t.doors.lastChange.mockReturnValue(103_000);
  t.doors.changedBetween.mockReturnValue(true);
  await t.say(turn('running'));
  await t.later(10_000);
  await t.say(turn('done'));
  await t.later(20_000);
  // Its own run wrote nothing.
  expect(t.result.current.notices).toMatchObject([{ found: { is: 'unchanged' } }]);
  t.unmount();
});

it('compares with that look once its own run has written', async () => {
  const t = setup();
  t.doors.lastChange.mockReturnValue(null);
  await t.send();
  await t.say(turn('queued'));
  t.now([A, B].map((m) => ({ ...m, look: looks(m.parts[0].value, [100, 70]) })));
  await t.later(5000);
  t.doors.lastChange.mockReturnValue(103_000);
  t.doors.changedBetween.mockReturnValue(true);
  await t.say(turn('running'));
  await t.later(10_000);
  t.doors.lastChange.mockReturnValue(Date.now());
  await t.say(turn('done'));
  await t.later(20_000);
  expect(t.result.current.notices).toMatchObject([{ found: { moved: { same: 2, differ: [] } } }]);
  t.unmount();
});

it('still looks when the tab is loaded again while it does, and forgets it only once it has said', async () => {
  const t = setup();
  await t.send();
  await t.say(turn('running'));
  await t.say(turn('done'));
  await t.later(500);
  t.unmount();
  expect(sessionStorage.length).toBe(1);
  const again = t.mount();
  await t.later(60_000);
  expect(again.result.current.notices).toMatchObject([{ found: { moved: { same: 2 } } }]);
  expect(sessionStorage.length).toBe(0);
  again.unmount();
});

it('says what came of each, one after another, until it is dismissed', async () => {
  const t = setup();
  await t.send();
  await t.send({ ...make, key: 'k2', name: 'BigCard' });
  await t.say(turn('done'), turn('done', { id: 't2', making: 'k2' }));
  expect(t.result.current.notices).toMatchObject([{ found: null }, { found: null }]);
  await t.later(60_000);
  expect(t.result.current.notices).toMatchObject([
    { name: 'OrderCard', found: { is: 'moved' } },
    { name: 'BigCard', found: { is: 'moved' } },
  ]);
  act(() => t.result.current.dismiss('k1'));
  expect(t.result.current.notices).toMatchObject([{ name: 'BigCard' }]);
  t.unmount();
});

it('says nothing of one taken off the queue before it began', async () => {
  const t = setup();
  await t.send();
  await t.say(turn('queued'));
  await t.say();
  await t.later(30_000);
  expect(t.result.current.notices).toEqual([]);
  t.unmount();
});

it('says there was nothing to compare where the code did not change', async () => {
  const t = setup();
  t.doors.lastChange.mockReturnValue(null);
  await t.send();
  await t.say(turn('running'));
  await t.say(turn('done'));
  await t.later(5000);
  expect(t.result.current.notices).toMatchObject([{ found: { is: 'unchanged' } }]);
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
  expect(again.result.current.notices).toMatchObject([{ found: { moved: { same: 2 } } }]);
  again.unmount();
});

describe('looks that are too big to keep for the tab', () => {
  afterEach(() => void vi.unstubAllGlobals());
  /** A tab's storage that has room for so many characters. */
  const full = (most: number) => {
    const items = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (value.length > most) throw new DOMException('full', 'QuotaExceededError');
        items.set(key, value);
      },
      removeItem: (key: string) => void items.delete(key),
      clear: () => items.clear(),
    });
    return items;
  };

  it('are compared all the same while the tab stays', async () => {
    full(400);
    const t = setup();
    await t.send();
    await t.say(turn('running'));
    await t.say(turn('done'));
    await t.later(20_000);
    expect(t.result.current.notices).toMatchObject([{ found: { moved: { same: 2, unchecked: 0 } } }]);
    t.unmount();
  });

  it('are said to be lost, never passed over, once it has loaded again', async () => {
    full(400);
    const t = setup();
    await t.send();
    await t.say(turn('running'));
    t.unmount();
    const again = t.mount();
    await t.later(0);
    t.state.turns = [turn('done')];
    again.rerender();
    await t.later(20_000);
    expect(again.result.current.notices).toMatchObject([
      { name: 'OrderCard', found: { moved: { same: 0, unchecked: 2, why: { unkept: 2 } } } },
    ]);
    again.unmount();
  });

  it('are let go of quietly where not even that much can be kept', async () => {
    const items = full(0);
    const t = setup();
    await t.send();
    expect(items.size).toBe(0);
    t.unmount();
  });
});

const shown = (notice: Partial<MadeNotice>) => {
  const goTo = vi.fn();
  const dismiss = vi.fn();
  const all = { key: 'k1', name: 'OrderCard', ended: null, found: null, ...notice };
  const { host, unmount } = render(createElement(MovedNotice, { notice: all, goTo, dismiss }));
  const status = host.querySelector('[role="status"]')?.textContent ?? '';
  return { host, status, goTo, dismiss, unmount };
};
const none = { same: 0, differ: [], shifted: 0, unchecked: 0, why: {}, onlyWords: 0 };

it('shows the places that look different, each a way to it, and never as nothing moved', () => {
  const row = {
    page: '/orders',
    selector: '.b',
    what: ['height 54px, was 50px'],
    frameId: 'f',
    label: 'Desk',
    now: '.x',
  };
  const t = shown({ found: { is: 'moved', made: true, moved: { ...none, same: 1, differ: [row] } } });
  expect(t.status).toContain('1 looks different');
  expect(t.host.textContent).not.toContain('Nothing moved');
  const button = [...t.host.querySelectorAll('button')].find((b) => b.textContent?.includes('Desk'));
  expect(button?.textContent).toContain('height 54px, was 50px');
  act(() => button?.click());
  expect(t.goTo).toHaveBeenCalledWith(row);
  t.unmount();
});

it('says nothing moved only of a component that was made, and first that its run was cut short', () => {
  const same = { ...none, same: 3 };
  const said = (notice: Partial<MadeNotice>) => {
    const t = shown(notice);
    t.unmount();
    return t.status;
  };
  expect(said({ found: { is: 'moved', made: true, moved: same } })).toBe('OrderCard Nothing moved');
  expect(said({ found: { is: 'moved', made: false, moved: same } })).toBe(
    'OrderCard No component called OrderCard was found',
  );
  expect(said({ ended: 'stopped', found: { is: 'moved', made: true, moved: same } })).toBe(
    'OrderCard Claude was stopped before it finished. Nothing moved',
  );
  expect(said({ found: { is: 'unchanged' } })).toContain('nothing to compare');
  expect(said({ found: { is: 'deployed' } })).toContain('once it’s deployed');
  expect(said({ found: { is: 'unheard' } })).toContain('can’t check this here');
  const unsure = shown({ found: { is: 'moved', made: null, moved: same } });
  expect(unsure.host.textContent).toContain('couldn’t be told');
  unsure.unmount();
});
