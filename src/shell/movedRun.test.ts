import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MatchRead } from '../shared/makeComponent.ts';
import { match } from './makeForm.testing.ts';
import { headline } from './movedCheck.ts';
import { type CheckDoors, checkMoved, lookAt, type MadeLook, parseLooks } from './movedRun.ts';

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => void vi.useRealTimers());

const A = match('.a', 'Lamp');
const B = match('.b', 'Desk');
const taller = (m: MatchRead): MatchRead => ({ ...m, rect: { ...m.rect, height: 99 } });
const look = (more: Partial<MadeLook> = {}): MadeLook => ({
  key: 'k1',
  name: 'OrderCard',
  sentAt: 50_000,
  asked: [A, B].map(({ page, selector }) => ({ page, selector })),
  screens: [{ frameId: 'f', matches: [A, B] }],
  ...more,
});

function doors(more: Partial<CheckDoors> = {}) {
  const loaded = new Map([['f', 95_000]]);
  const d = {
    now: () => Date.now(),
    read: vi.fn(async (): Promise<(MatchRead | null)[] | null> => [A, B]),
    has: vi.fn(() => true),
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

it('checks nothing of a screen that is in use and has the old code, is gone, or never loads again', async () => {
  const stale = { hasCode: () => false };
  for (const more of [{ ...stale, inUse: () => true }, { has: () => false }, { ...stale, reload: vi.fn() }]) {
    const d = doors(more);
    expect(headline((await run(look(), d))!)).toBe('2 not checked');
    expect(d.read).not.toHaveBeenCalled();
  }
  expect(headline((await run(look(), doors({ read: vi.fn(async () => null) })))!)).toBe('2 not checked');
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
  expect(headline((await done)!)).toBe('2 not checked');
});

it('takes a look of the matches chosen, in each screen that has them', async () => {
  const read = vi.fn(async (id: string) => (id === 'gone' ? null : [A, null]));
  const plan = [
    { frameId: 'f', refs: [A, B] },
    { frameId: 'gone', refs: [A] },
  ];
  expect(await lookAt(plan, read)).toEqual([{ frameId: 'f', matches: [A] }]);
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
  ])
    expect(parseLooks(bad)).toEqual([]);
});
