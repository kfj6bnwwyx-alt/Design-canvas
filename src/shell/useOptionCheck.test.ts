// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { AskRequest, Turn } from '../shared/claude.ts';
import type { SheetPlan } from '../shared/componentSheet.ts';
import { OptionNotice } from './OptionNotice.tsx';
import type { OptionDoors } from './optionRun.ts';
import { render, renderHook } from './testRender.ts';
import { useOptionCheck } from './useOptionCheck.ts';

beforeEach(() => void vi.useFakeTimers({ now: 100_000 }));
afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
});

const component = { id: 'src/B.tsx#B', name: 'B' };
const PATH = '/.canvas-sheet/B.html';
const source = { id: 's', path: PATH, device: 'Laptop', x: 0, y: 0 } as FrameModel;
const winner = { ...source, id: 'o', path: '/__canvas-draft/roomy', name: 'Roomy', component, adds: ['icon'] };

function setup(source_ = source, lastChange: () => number | null = () => null) {
  const state = { turns: [] as Turn[], heard: true, project: 'p' as string | null };
  const doors = {
    now: () => Date.now(),
    read: async () => null,
    sizeOf: () => 'Laptop',
    hears: () => 'yes',
    isMade: async () => true,
    changedBetween: () => false,
    lastChange,
    hasCode: () => true,
    wake: async () => {},
    refresh: async () => {},
    inUse: () => false,
    reload: () => {},
    screen: (what: string) => ({ id: what, device: 'Laptop' }),
    own: () => [],
    names: async () => ['B/default'],
  } satisfies OptionDoors;
  const ask = vi.fn(async (_: AskRequest) => true);
  const plan = async () => ({ path: PATH, names: ['B/default'], why: null }) as unknown as SheetPlan;
  const mount = () => renderHook(() => useOptionCheck({ ...state, doors, ask, plan }));
  const view = mount();
  const later = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
  const pick = () => act(() => view.result.current.change({ source: source_, winner, remove: [], next: 'component' }));
  const say = async (status: Turn['status'], on = view) => {
    const making = ask.mock.calls[0][0].component?.key;
    state.turns = [{ id: 't', prompt: 'x', parts: [], making, status }];
    on.rerender();
    await later();
  };
  return { ask, view, mount, later, pick, say, now: () => view.result.current };
}

it('asks for the component to be changed by its id, with what the option adds', async () => {
  const { pick, ask } = setup();
  await pick();
  expect(ask).toHaveBeenCalledWith({
    prompt: 'Change B to look like the option “Roomy”, everywhere it is used',
    mode: 'change',
    pick: { name: 'Roomy', page: winner.path },
    target: { page: PATH, device: 'Laptop', name: 'Laptop' },
    component: {
      key: expect.stringMatching(/^pick-/),
      id: component.id,
      name: '',
      file: '',
      cells: [],
      adds: ['icon'],
    },
  });
});

it('looks once the run is over, and says so until it is dismissed', async () => {
  const { pick, say, later, now } = setup();
  await pick();
  await say('running');
  await later(30_000);
  expect(now().notices).toEqual([]);
  await say('done');
  expect(now().notices).toMatchObject([{ name: 'B', found: null }]);
  await later(60_000);
  expect(now().notices).toMatchObject([{ found: { is: 'uncompared', why: 'unchanged' } }]);
  act(() => now().dismiss(now().notices[0].key));
  expect(now().notices).toEqual([]);
});

it('looks after the tab was loaded again too, and says when the run was stopped', async () => {
  const { pick, say, later, view, mount } = setup();
  await pick();
  await say('running');
  view.unmount();
  const again = mount();
  await later();
  await say('stopped', again);
  await later(60_000);
  expect(again.result.current.notices).toMatchObject([{ ended: 'stopped' }]);
});

it('compares nothing for an option that was drawn of one use, and says why', async () => {
  const { pick, say, later, now } = setup({ ...source, path: '/orders' });
  await pick();
  await say('done');
  await later(60_000);
  expect(now().notices).toMatchObject([{ found: { is: 'uncompared', why: 'noSheet' } }]);
});

it('tells each part that differs, as a way to it, and why some weren’t checked', () => {
  const goTo = vi.fn();
  const found = {
    is: 'compared' as const,
    sheet: 's',
    same: 1,
    differ: [
      { cell: 'B/calm', what: ['height 40px, the option 36px'] },
      { cell: 'B/loud', what: ['color red, the option blue'] },
    ],
    unchecked: [{ cell: 'B/icon', why: 'notDrawn' as const }],
  };
  const props = { goTo, dismiss: vi.fn() };
  const { host } = render(
    createElement(OptionNotice, { notice: { key: 'k', name: 'B', ended: null, found }, ...props }),
  );
  const text = host.textContent ?? '';
  for (const said of [
    '2 parts differ, 1 not checked',
    'B/calm',
    'height 40px, the option 36px',
    'The option doesn’t show it.',
  ])
    expect(text).toContain(said);
  host.querySelector<HTMLButtonElement>('li button')?.click();
  expect(goTo).toHaveBeenCalledWith('s', 'B/calm');
  const alike = { ...found, differ: [], unchecked: [] };
  const same = render(
    createElement(OptionNotice, { notice: { key: 'k', name: 'B', ended: null, found: alike }, ...props }),
  );
  expect(same.host.textContent).toContain('Looks like the option');
});
