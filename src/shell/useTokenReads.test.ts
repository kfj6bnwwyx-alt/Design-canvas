// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { renderHook } from './testRender.ts';
import { useTokenReads } from './useTokenReads.ts';

const frame = { id: 'a', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;
const inspectors = { send: vi.fn() } as unknown as Inspectors;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useTokenReads', () => {
  it('counts a screen that never answers a read as having had its say, naming no token for it', async () => {
    const { result } = renderHook(() => useTokenReads(inspectors, [frame]));
    expect(result.current.reported(frame)).toBe(false);
    const before = result.current.learned;
    let answer: unknown = 'pending';
    await act(async () => {
      void result.current.read('a').then((a) => {
        answer = a;
      });
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(answer).toBeNull();
    expect(result.current.reported(frame)).toBe(true);
    expect(result.current.has(frame, '--brand')).toBe(false);
    expect(result.current.learned).toBeGreaterThan(before);
  });

  it('still takes a real answer, with its tokens, after a silent one', async () => {
    const { result } = renderHook(() => useTokenReads(inspectors, [frame]));
    await act(async () => {
      void result.current.read('a');
      await vi.advanceTimersByTimeAsync(2000);
    });
    await act(async () => {
      void result.current.read('a');
      result.current.answered({
        type: 'tokens-read',
        requestId: 't2',
        tokens: [{ name: '--brand', value: 'red' }],
      } as never);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.has(frame, '--brand')).toBe(true);
  });
});
