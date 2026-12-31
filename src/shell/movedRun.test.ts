import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchRead } from '../shared/makeComponent.ts';
import { looks, match, seen } from './makeForm.testing.ts';
import { headline } from './movedCheck.ts';
import { type CheckDoors, checkMoved, findOut, lookAt, type MadeLook, parseLooks, startOver } from './movedRun.ts';

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => void vi.useRealTimers());

const A = seen('.a', 'Lamp');
const B = seen('.b', 'Desk');
const taller = (m: MatchRead): MatchRead => ({ ...m, look: looks(m.parts[0].value, [100, 99]) });
const look = (more: Partial<MadeLook> = {}): MadeLook => ({
  key: 'k1',
  name: 'OrderCard',
  sentAt: 50_000,
  asked: [A, B].map(({ page, selector }) => ({ page, selector })),
  screens: [{ frameId: 'f', size: 'Laptop', matches: [A, B] }],
  ...more,
});

function doors(more: Partial<CheckDoors> = {}) {
  const loaded = new Map([['f', 95_000]]);
  const d = {
    now: () => Date.now(),
    read: vi.fn(async (): Promise<(MatchRead | null)[] | null> => [A, B]),
    sizeOf: vi.fn((): string | null => 'Laptop'),
    hears: vi.fn((): 'yes' | 'no' | 'deployed' => 'yes'),
    isMade: vi.fn(async (): Promise<boolean | null> => true),
    changedBetween: vi.fn(() => false),
    lastChange: vi.fn((): number | null => 90_000),
    hasCode: vi.fn((id: string, at: number) => (loaded.get(id) ?? 0) > at),
    wake: vi.fn(async () => {}),
    refresh: vi.fn(async () => {}),
    inUse: vi.fn(() => false),
    reload: vi.fn((id: string) => void loaded.set(id, Date.now() + 1)),
    ...more,
  };
  return d satisfies CheckDoors;
}
const run = async (l: MadeLook, d: CheckDoors) => {
  const done = checkMoved(l, d);
  await vi.advanceTimersByTimeAsync(120_000);
  return done;
};

it('says nothing moved once every page has the code and looks as it did, twice running', async () => {
  const d = doors();
  const got = await run(look(), d);
  expect(got && headline(got)).toBe('Nothing moved');
  expect(d.reload).not.toHaveBeenCalled();
  expect(d.read).toHaveBeenCalledTimes(2);
});

it('keeps a look by any name a component may have, not only one the form would give', () => {
  const kept = (name: string) => parseLooks(JSON.stringify([look({ name })]));
  for (const name of ['Order_Card', '$Card', 'orderCard']) expect(kept(name)).toHaveLength(1);
  for (const name of ['Order Card', '', '1Card']) expect(kept(name)).toEqual([]);
});

it('compares nothing where the code never changed', async () => {
  expect(await run(look(), doors({ lastChange: () => 40_000 }))).toBeNull();
  expect(await run(look(), doors({ lastChange: () => null }))).toBeNull();
});

it('hears a change whose file was written just as the run ended', async () => {
  let at: number | null = null;
  setTimeout(() => (at = 100_400), 500);
  const d = doors({ lastChange: () => at, hasCode: () => true });
  expect(await run(look(), d)).not.toBeNull();
});

it('gives a page still drawing time to come to what it was, and says what is different when it never does', async () => {
  let n = 0;
  const read = vi.fn(async () => (++n < 4 ? [taller(A), B] : [A, B]));
  expect(headline((await run(look(), doors({ read })))!)).toBe('Nothing moved');
  const got = await run(look(), doors({ read: vi.fn(async () => [taller(A), B]) }));
  expect(got).toMatchObject({ same: 1, differ: [{ selector: '.a' }] });
});

it('loads a page again that has not taken the code, and reads it only then', async () => {
  const old = new Map([['f', 80_000]]);
  const order: string[] = [];
  const d = doors({
    hasCode: (id, at) => (old.get(id) ?? 0) > at,
    reload: vi.fn((id: string) => {
      order.push('reload');
      setTimeout(() => old.set(id, Date.now()), 300);
    }),
    read: vi.fn(async () => {
      order.push('read');
      return [A, B];
    }),
  });
  expect(headline((await run(look(), d))!)).toBe('Nothing moved');
  expect(order.slice(0, 2)).toEqual(['reload', 'read']);
  expect(d.reload).toHaveBeenCalledTimes(1);
});

it('checks nothing of a screen that can’t show the new code, and says why', async () => {
  const stale = { hasCode: () => false };
  for (const [more, why] of [
    [{ ...stale, inUse: () => true }, 'inUse'],
    [{ sizeOf: () => null }, 'offBoard'],
    [{ ...stale, reload: vi.fn() }, 'oldCode'],
  ] as const) {
    const d = doors(more);
    const got = (await run(look(), d))!;
    expect([headline(got), got.why]).toEqual(['2 not checked', { [why]: 2 }]);
    expect(d.read).not.toHaveBeenCalled();
  }
  expect((await run(look(), doors({ read: vi.fn(async () => null) })))?.why).toEqual({ silent: 2 });
});

it('checks nothing of a screen that has another size by now, even while it is read', async () => {
  let size = 'Laptop';
  const read = vi.fn(async () => {
    size = 'Phone';
    return [taller(A), B];
  });
  expect(await run(look(), doors({ sizeOf: () => size, read }))).toMatchObject({ differ: [], why: { resized: 2 } });
});

it('wakes and loads two screens at a time', async () => {
  let [now, most] = [0, 0];
  const wake = vi.fn(async () => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 1000));
    now--;
  });
  const screens = ['a', 'b', 'c', 'd', 'e'].map((frameId) => ({ frameId, size: 'Laptop', matches: [A, B] }));
  expect(headline((await run(look({ screens }), doors({ wake, hasCode: () => true })))!)).toBe('Nothing moved');
  expect(most).toBe(2);
});

it('looks again from the start when the code changes meanwhile', async () => {
  let at = 90_000;
  const d = doors({
    lastChange: () => at,
    hasCode: () => true,
    read: vi.fn(async () => {
      if (at === 90_000) at = Date.now();
      return at + 1500 < Date.now() ? [taller(A), B] : [A, B];
    }),
  });
  expect(await run(look(), d)).toMatchObject({ differ: [{ selector: '.a' }] });
});

it('is done in the end with code that never stops changing, and claims nothing of it', async () => {
  const d = doors({ lastChange: () => Date.now(), hasCode: () => true });
  const done = checkMoved(look(), d);
  await vi.advanceTimersByTimeAsync(300_000);
  expect((await done)?.why).toEqual({ changing: 2 });
});

it('says that it can’t tell where no change to the code would be heard of, and looks at nothing', async () => {
  for (const [hears, is] of [
    ['deployed', 'deployed'],
    ['no', 'unheard'],
  ] as const) {
    const d = doors({ hears: () => hears, lastChange: () => null });
    expect(await findOut(look(), d)).toEqual({ is });
    expect(d.read).not.toHaveBeenCalled();
  }
});

it('asks whether there is a component of the name once the code is still', async () => {
  const d = doors({ isMade: vi.fn(async () => false) });
  const done = findOut(look(), d);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await done).toMatchObject({ is: 'moved', made: false, moved: { same: 2 } });
  expect(d.isMade).toHaveBeenCalledWith('OrderCard');
});

describe('one that waited behind other work', () => {
  const again = async (d: CheckDoors, sawStart = true) => {
    const done = startOver(look({ waited: true }), d, sawStart);
    await vi.advanceTimersByTimeAsync(60_000);
    return done;
  };

  it('is measured again once the pages have what that work changed, and goes by changes since', async () => {
    const order: string[] = [];
    const d = doors({
      changedBetween: () => true,
      hasCode: () => order.includes('reload'),
      reload: () => void order.push('reload'),
      read: vi.fn(async () => {
        order.push('read');
        return [taller(A), B];
      }),
    });
    const got = await again(d);
    expect(order).toEqual(['reload', 'read']);
    expect(got).toMatchObject({ sentAt: 100_000, screens: [{ matches: [taller(A), B] }] });
    expect(got.waited).toBeUndefined();
  });

  it('keeps the look it had where nothing changed meanwhile', async () => {
    const d = doors();
    const { waited: _, ...same } = look();
    expect(await again(d)).toEqual(same);
    expect(d.read).not.toHaveBeenCalled();
  });

  it('is not checked where its own run had begun to change the code, or may have', async () => {
    const changed = { changedBetween: () => true };
    let n = 0;
    for (const [d, saw] of [
      [doors({ ...changed, lastChange: () => 100_900 }), true],
      [doors({ ...changed, lastChange: () => (n++ ? 103_000 : 90_000) }), true],
      [doors({ ...changed, read: vi.fn(async () => null) }), true],
      [doors(), false],
    ] as const) {
      vi.setSystemTime(100_000);
      const got = await again(d, saw);
      expect(got.screens).toMatchObject([{ late: true }]);
      expect((await run(got, doors({ lastChange: () => 110_000, hasCode: () => true })))?.why).toEqual({ late: 2 });
    }
    expect((await again(doors({ lastChange: () => null }), false)).screens[0].late).toBeUndefined();
  });
});

it('takes a look of the matches chosen, in each screen that has them', async () => {
  const read = vi.fn(async (id: string) => (id === 'gone' ? null : [A, null]));
  const plan = [
    { frameId: 'f', refs: [A, B] },
    { frameId: 'gone', refs: [A] },
  ];
  expect(await lookAt(plan, { read, sizeOf: () => 'Laptop' })).toEqual([
    { frameId: 'f', size: 'Laptop', matches: [A] },
  ]);
});

it('reads back only what it could have kept', () => {
  expect(parseLooks(JSON.stringify([look()]))).toEqual([look()]);
  for (const bad of [
    null,
    '{',
    '{}',
    JSON.stringify([{ ...look(), name: 'order card' }]),
    JSON.stringify([{ ...look(), sentAt: 'x' }]),
    JSON.stringify([{ ...look(), screens: [{ frameId: 'f', matches: [{ selector: '.a' }] }] }]),
    JSON.stringify([{ ...look(), asked: [{ page: 1 }] }]),
    JSON.stringify([{ ...look(), screens: [{ frameId: 'f', size: '', matches: [match('.a', 'x')] }] }]),
  ])
    expect(parseLooks(bad)).toEqual([]);
});
