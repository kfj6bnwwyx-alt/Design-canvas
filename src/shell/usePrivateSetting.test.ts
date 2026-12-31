// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { leaveOutStore } from './leaveOutStore.ts';
import { renderHook } from './testRender.ts';
import { usePrivateSetting } from './usePrivateSetting.ts';

const heard = vi.hoisted(() => new Map<string, () => void>());
vi.mock('./serverEvents.ts', () => ({ useServerEvent: (name: string, on: () => void) => heard.set(name, on) }));

afterEach(() => vi.unstubAllGlobals());

it('reads what is left out again as the canvas answers after a restart, with nobody having said it changed', async () => {
  const leaveOut = { selectors: ['.since-restart'], problem: null };
  vi.stubGlobal('fetch', async () => Response.json({ leaveOut }));
  renderHook(() => usePrivateSetting({ say: () => {}, unsay: () => {} }));
  expect(leaveOutStore.selectors()).toEqual([]);
  await act(async () => heard.get('board-now')?.());
  await vi.waitFor(() => expect(leaveOutStore.selectors()).toEqual(['.since-restart']));
});
