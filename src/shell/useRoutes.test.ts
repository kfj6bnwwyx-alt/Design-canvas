// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_ROUTES } from './editPages.ts';
import { renderHook } from './testRender.ts';
import { useRoutes } from './useRoutes.ts';

const events = vi.hoisted(() => ({ code: () => {} }));
vi.mock('./serverEvents.ts', () => ({
  useServerEvent: (_event: string, handler: () => void) => {
    events.code = handler;
  },
}));

let answer: () => Promise<unknown>;
const routes =
  (patterns: string[], read = true) =>
  async () => ({
    ok: true,
    json: async () => ({ read, paths: [], patterns }),
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', () => answer());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useRoutes', () => {
  it('goes by the routes read at the start, and by those read once the code has been still', async () => {
    answer = routes(['/orders/:id']);
    const { result, unmount } = renderHook(useRoutes);
    expect(result.current).toBe(NO_ROUTES);
    await settle();
    expect(result.current.routeOf('/orders/1')).toBe('/orders/:id');
    answer = routes([]);
    events.code();
    await settle(500);
    expect(result.current.routeOf('/orders/1')).toBe('/orders/:id');
    await settle(600);
    expect(result.current).toBe(NO_ROUTES);
    unmount();
  });

  it('is the same object while the routes are, and keeps them when no answer comes', async () => {
    answer = routes(['/orders/:id']);
    const { result, unmount } = renderHook(useRoutes);
    await settle();
    const first = result.current;
    events.code();
    await settle(1100);
    expect(result.current).toBe(first);
    answer = () => Promise.reject(new Error('away'));
    events.code();
    await settle(1100);
    expect(result.current).toBe(first);
    unmount();
  });

  it('groups nothing where the routes could not be read', async () => {
    answer = routes(['/orders/:id'], false);
    const { result, unmount } = renderHook(useRoutes);
    await settle();
    expect(result.current).toBe(NO_ROUTES);
    unmount();
  });
});
