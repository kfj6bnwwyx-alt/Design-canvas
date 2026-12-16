// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTICE_MS } from './blocked.ts';
import { renderHook } from './testRender.ts';
import { useTrouble } from './useTrouble.ts';

describe('useTrouble', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says nothing until told, then fades', () => {
    const { result, unmount } = renderHook(useTrouble);
    expect(result.current.text).toBeNull();
    act(() => result.current.say('Nope'));
    expect(result.current.text).toBe('Nope');
    act(() => vi.advanceTimersByTime(NOTICE_MS + 1));
    expect(result.current.text).toBeNull();
    unmount();
  });

  it('a newer line replaces the one showing and gets its own time', () => {
    const { result, unmount } = renderHook(useTrouble);
    act(() => result.current.say('First'));
    act(() => vi.advanceTimersByTime(NOTICE_MS - 100));
    act(() => result.current.say('Second'));
    act(() => vi.advanceTimersByTime(200));
    expect(result.current.text).toBe('Second');
    act(() => result.current.dismiss());
    expect(result.current.text).toBeNull();
    unmount();
  });

  it('keeps a line that was told to stay, until it is dismissed', () => {
    const { result, unmount } = renderHook(useTrouble);
    act(() => result.current.say('Copy this', true));
    act(() => vi.advanceTimersByTime(NOTICE_MS * 5));
    expect(result.current.text).toBe('Copy this');
    act(() => result.current.dismiss());
    expect(result.current.text).toBeNull();
    unmount();
  });
});
