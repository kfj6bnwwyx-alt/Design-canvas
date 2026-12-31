import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MatchRead, MatchRef } from '../shared/makeComponent.ts';
import type { PlaceLook } from '../shared/placeLook.ts';
import { looks, match } from './makeForm.testing.ts';
import { cellRef, checkOption, type OptionDoors, type Picked, parsePicked } from './optionRun.ts';

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => void vi.useRealTimers());

const PICKED: Picked = {
  key: 'pick-1',
  component: 'src/B.tsx#Button',
  name: 'Button',
  optionId: 'o',
  path: '/.canvas-sheet/Button.html',
  names: ['Button/calm', 'Button/"loud"'],
  sentAt: 50_000,
};
const Save = looks('Save');
type Shown = Record<string, (at: number) => PlaceLook | null>;

function doors(more: Partial<OptionDoors> = {}, sheet: Shown = {}, option: Shown = {}) {
  let n = 0;
  const loaded = new Map([['s', 95_000]]);
  const answer = (shown: Shown, refs: MatchRef[]): (MatchRead | null)[] =>
    refs.map(({ selector }) => {
      const cell = PICKED.names.find((name) => cellRef(name).selector === selector) ?? '';
      const look = (shown[cell] ?? (() => Save))(n++);
      return look && match(selector, cell, { look });
    });
  return {
    now: () => Date.now(),
    read: vi.fn(async (id: string, refs: MatchRef[]) => answer(id === 's' ? sheet : option, refs)),
    sizeOf: () => 'Laptop',
    hears: () => 'yes',
    isMade: async () => true,
    changedBetween: () => false,
    lastChange: vi.fn((): number | null => 90_000),
    hasCode: vi.fn((id: string, at: number) => (loaded.get(id) ?? 0) > at),
    wake: vi.fn(async () => {}),
    refresh: async () => {},
    inUse: () => false,
    reload: vi.fn((id: string) => void loaded.set(id, Date.now() + 1)),
    screen: (what: string) => (what === 'o' ? { id: 'o', device: 'Laptop' } : { id: 's', device: 'Laptop' }),
    own: () => [],
    names: async () => PICKED.names,
    ...more,
  } satisfies OptionDoors;
}
const run = async (d: OptionDoors, picked = PICKED) => {
  const done = checkOption(picked, d);
  await vi.advanceTimersByTimeAsync(120_000);
  return done;
};

it('compares each cell once the sheet has the new code, waking both screens', async () => {
  const d = doors();
  expect(await run(d)).toEqual({ is: 'compared', sheet: 's', same: 2, differ: [], unchecked: [] });
  expect(vi.mocked(d.wake).mock.calls.flat()).toEqual(expect.arrayContaining(['s', 'o']));
  expect(d.reload).not.toHaveBeenCalled();
  const old = doors({ lastChange: () => 97_000 });
  expect(await run(old)).toMatchObject({ same: 2 });
  expect(old.reload).toHaveBeenCalledWith('s');
});

it('gives the sheet time to draw, and tells what differs when it never comes to it', async () => {
  const late = await run(doors({}, { 'Button/calm': (n) => (n < 20 ? looks('…') : Save) }));
  expect(late).toMatchObject({ same: 2, differ: [] });
  const never = await run(doors({}, { 'Button/calm': () => looks('Send') }));
  expect(never).toMatchObject({ same: 1, differ: [{ cell: 'Button/calm' }] });
});

it('goes on looking while an example is still being drawn, however alike or unlike what is there looks', async () => {
  const wrapped = { ...Save, elements: [...Save.elements, { ...Save.elements[1], depth: 2 }] };
  let n = 0;
  const d = doors();
  const read = vi.fn(async (id: string, refs: MatchRef[]) => {
    const got = await d.read(id, refs);
    const isDrawing = id === 's' && n++ < 8;
    return isDrawing ? (got ?? []).map((m) => m && { ...m, look: wrapped, drawing: true as const }) : got;
  });
  expect(await run({ ...d, read })).toMatchObject({ same: 2, unchecked: [] });
  // The page has arrived, and the last element is in on the fifth read.
  const last = doors({}, { 'Button/calm': (n) => (n < 16 ? wrapped : Save) });
  expect(await run(last)).toMatchObject({ same: 2, unchecked: [] });
  // One built otherwise for good is said to be, once it has had its time.
  const built = doors({}, { 'Button/calm': () => wrapped });
  expect(await run(built)).toMatchObject({ same: 1, unchecked: [{ why: 'built' }] });
});

it('says which the sheet has that the option was never drawn with', async () => {
  const got = await run(doors({ names: async () => [...PICKED.names, 'Button/icon'] }));
  expect(got).toMatchObject({ same: 2, unchecked: [{ cell: 'Button/icon', why: 'notDrawn' }] });
});

it('says why nothing could be compared', async () => {
  const uncompared = async (more: Partial<OptionDoors>, picked = PICKED) => {
    const got = await run(doors(more), picked);
    return got.is === 'uncompared' ? got.why : got.is;
  };
  expect(await uncompared({}, { ...PICKED, path: null })).toBe('noSheet');
  expect(await uncompared({}, { ...PICKED, names: [] })).toBe('noNames');
  expect(await uncompared({ screen: (what) => (what === 'o' ? null : { id: 's', device: 'Laptop' }) })).toBe(
    'noOption',
  );
  expect(await uncompared({ screen: (what) => (what === 'o' ? { id: 'o', device: 'Laptop' } : null) })).toBe(
    'offBoard',
  );
  expect(await uncompared({ screen: (what) => ({ id: what === 'o' ? 'o' : 's', device: what }) })).toBe('sizes');
  expect(await uncompared({ hears: () => 'no' })).toBe('unheard');
  expect(await uncompared({ hears: () => 'deployed' })).toBe('deployed');
  expect(await uncompared({ lastChange: () => 40_000 })).toBe('unchanged');
  expect(await uncompared({ hasCode: () => false })).toBe('oldCode');
  expect(await uncompared({ hasCode: () => false, inUse: () => true })).toBe('inUse');
  expect(await uncompared({ read: async () => null })).toBe('silent');
  let at = 90_000;
  expect(await uncompared({ hasCode: () => true, lastChange: () => ++at })).toBe('changing');
});

it('is kept for the tab as it was, and what isn’t whole is dropped', () => {
  expect(parsePicked(JSON.stringify([PICKED, { ...PICKED, names: [1] }, { key: 'x' }]))).toEqual([PICKED]);
  expect(parsePicked('{')).toEqual([]);
  expect(parsePicked(null)).toEqual([]);
});
