// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_ROUTES } from '../model/editPages.ts';
import { givePageKey } from './testPage.ts';
import { renderHook } from './testRender.ts';
import { useRoutes } from './useRoutes.ts';

const events = vi.hoisted(() => ({ code: () => {}, setting: () => {} }));
vi.mock('./serverEvents.ts', () => ({
  useServerEvent: (event: string, handler: () => void) => {
    events[event === 'code-changed' ? 'code' : 'setting'] = handler;
  },
}));

const trouble = { say: vi.fn(), unsay: vi.fn() };
let answer: (url?: string, init?: RequestInit) => Promise<unknown>;
const routes =
  (patterns: string[], read = true) =>
  async () => ({
    ok: true,
    json: async () => ({ read, paths: [], patterns }),
  });

beforeEach(() => {
  givePageKey();
  vi.useFakeTimers();
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => answer(url, init));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useRoutes', () => {
  it('goes by the routes read at the start, and by those read once the code has been still', async () => {
    answer = routes(['/orders/:id']);
    const { result, unmount } = renderHook(() => useRoutes(trouble));
    expect(result.current.pages).toBe(NO_ROUTES);
    await settle();
    expect(result.current.pages.routeOf('/orders/1')).toBe('/orders/:id');
    answer = routes([]);
    events.code();
    await settle(500);
    expect(result.current.pages.routeOf('/orders/1')).toBe('/orders/:id');
    await settle(600);
    expect(result.current.pages).toBe(NO_ROUTES);
    unmount();
  });

  it('is the same object while the routes are, and keeps them when no answer comes', async () => {
    answer = routes(['/orders/:id']);
    const { result, unmount } = renderHook(() => useRoutes(trouble));
    await settle();
    const first = result.current.pages;
    events.code();
    await settle(1100);
    expect(result.current.pages).toBe(first);
    answer = () => Promise.reject(new Error('away'));
    events.code();
    await settle(1100);
    expect(result.current.pages).toBe(first);
    unmount();
  });

  it('groups nothing where the routes could not be read', async () => {
    answer = routes(['/orders/:id'], false);
    const { result, unmount } = renderHook(() => useRoutes(trouble));
    await settle();
    expect(result.current.pages.unread).toBe(true);
    expect(result.current.pages.same('/orders/1', '/orders/2')).toBe(false);
    unmount();
  });

  const withSetting = (setting: object) => async () => ({
    ok: true,
    json: async () => ({ read: true, paths: [], patterns: ['/orders/:id'], setting }),
  });
  const NONE = { apart: [], same: [], problem: null };

  it('keeps a route apart when asked, at once, and follows the file when it changes', async () => {
    answer = withSetting(NONE);
    const { result, unmount } = renderHook(() => useRoutes(trouble));
    await settle();
    const asked: unknown[] = [];
    answer = async (_url, init) => {
      asked.push(JSON.parse(String(init?.body)));
      return { ok: true, json: async () => ({ setting: { ...NONE, apart: ['/orders/:id'] } }) };
    };
    result.current.change({ route: '/orders/:id', as: 'apart' });
    await settle();
    expect(asked).toEqual([{ route: '/orders/:id', as: 'apart' }]);
    expect(result.current.pages.same('/orders/1', '/orders/2')).toBe(false);
    expect(result.current.pages.apartOf('/orders/1')).toBe('/orders/:id');
    answer = withSetting(NONE);
    events.setting();
    await settle();
    expect(result.current.pages.same('/orders/1', '/orders/2')).toBe(true);
    unmount();
  });

  it('says why a change was refused, and leaves the pages as they were', async () => {
    answer = withSetting(NONE);
    const { result, unmount } = renderHook(() => useRoutes(trouble));
    await settle();
    answer = async () => ({ ok: false, json: async () => ({ error: 'No room.' }) });
    result.current.change({ route: '/orders/:id', as: 'apart' });
    await settle();
    expect(trouble.say).toHaveBeenCalledWith('No room.');
    answer = () => Promise.reject(new Error('away'));
    result.current.change({ route: '/orders/:id', as: 'apart' });
    await settle();
    expect(trouble.say).toHaveBeenLastCalledWith(expect.stringContaining('wasn’t saved'));
    expect(result.current.pages.same('/orders/1', '/orders/2')).toBe(true);
    unmount();
  });

  it('groups nothing by a file that can’t be used, and says so until it’s put right', async () => {
    answer = withSetting({ ...NONE, problem: 'Broken.' });
    const { result, unmount } = renderHook(() => useRoutes(trouble));
    await settle();
    expect(result.current.pages).toBe(NO_ROUTES);
    expect(trouble.say).toHaveBeenCalledWith('Broken.', true);
    answer = withSetting(NONE);
    events.setting();
    await settle();
    expect(trouble.unsay).toHaveBeenCalledWith('Broken.');
    expect(result.current.pages.same('/orders/1', '/orders/2')).toBe(true);
    unmount();
  });
});
