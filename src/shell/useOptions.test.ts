// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { renderHook } from './testRender.ts';
import { useOptions } from './useOptions.ts';

const component = { id: 'src/B.tsx#B', name: 'B' };
const frame = (id: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: `/${id}`,
  device: 'Laptop',
  x: 0,
  y: 0,
  ...more,
});
const sheet = frame('s');
const option = (id: string) => frame(id, { path: `/__canvas-draft/${id}`, optionOf: 's', component });

function setup(frames = [sheet, option('x'), option('y'), option('z')]) {
  const doors = {
    checkpoint: vi.fn(),
    removeFrames: vi.fn(),
    updateFrame: vi.fn(),
    discardVariant: vi.fn(),
    sendVersion: vi.fn(async () => {}),
    readDraft: vi.fn(async () => null),
    replaceDraft: vi.fn(async () => {}),
    select: vi.fn(),
    ask: vi.fn(async () => {}),
    changeComponent: vi.fn(async () => {}),
  };
  const view = renderHook(() => useOptions({ frames, working: false, ...doors }));
  return { doors, pick: (id: string) => act(() => view.result.current(id)) };
}

it('takes the others off in one step and asks for the component to be changed', async () => {
  const { doors, pick } = setup();
  await pick('x');
  expect(doors.checkpoint).toHaveBeenCalledTimes(1);
  expect(doors.removeFrames).toHaveBeenCalledWith(['y', 'z']);
  expect(doors.updateFrame).toHaveBeenCalledWith('x', { optionOf: undefined });
  expect(doors.changeComponent).toHaveBeenCalledWith(expect.objectContaining({ winner: option('x'), source: sheet }));
  expect(doors.ask).not.toHaveBeenCalled();
});

it('makes one run of two picked in quick succession', async () => {
  const { doors, pick } = setup();
  await Promise.all([pick('x'), pick('y')]);
  expect(doors.changeComponent).toHaveBeenCalledTimes(1);
  expect(doors.checkpoint).toHaveBeenCalledTimes(1);
});

it('asks nothing when the sheet is kept as it is', async () => {
  const { doors, pick } = setup();
  await pick('s');
  expect(doors.removeFrames).toHaveBeenCalledWith(['x', 'y', 'z']);
  expect([doors.changeComponent, doors.ask].some((f) => f.mock.calls.length)).toBe(false);
});

it('refuses one of a sheet that has lost its component, says so, and changes nothing', async () => {
  const s = frame('s', { path: '/.canvas-sheet/B.html' });
  const { doors, pick } = setup([s, { ...option('x'), component: undefined }, option('y')]);
  await expect(pick('x')).rejects.toThrow(/which component/);
  for (const door of [doors.checkpoint, doors.removeFrames, doors.updateFrame, doors.ask, doors.changeComponent])
    expect(door).not.toHaveBeenCalled();
});
