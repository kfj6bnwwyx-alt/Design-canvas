// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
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

  it('asks for the themes the board has edits in, and for none when it has none', async () => {
    const send = vi.fn();
    const sending = { send } as unknown as Inspectors;
    let scopes: string[] = [];
    const { result, rerender } = renderHook(() => useTokenReads(sending, [frame], scopes));
    await act(async () => {
      void result.current.read('a');
    });
    expect(send).toHaveBeenLastCalledWith('a', { type: 'read-tokens', requestId: expect.any(String) });
    scopes = ['.dark'];
    rerender();
    await act(async () => {
      void result.current.read('a');
    });
    expect(send).toHaveBeenLastCalledWith('a', {
      type: 'read-tokens',
      requestId: expect.any(String),
      scopes: ['.dark'],
    });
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

  it('reports the most tokens any screen left out, and none once a read leaves none out', async () => {
    const { result } = renderHook(() => useTokenReads(inspectors, [frame, { ...frame, id: 'b' }]));
    const answer = async (frameId: string, requestId: string, omitted?: number) => {
      await act(async () => {
        void result.current.read(frameId);
        result.current.answered({
          type: 'tokens-read',
          requestId,
          tokens: [],
          ...(omitted !== undefined && { omitted }),
        } as never);
        await vi.advanceTimersByTimeAsync(0);
      });
    };
    expect(result.current.omitted).toBe(0);
    await answer('a', 't1', 40);
    await answer('b', 't2', 7);
    expect(result.current.omitted).toBe(40);
    await answer('a', 't3');
    expect(result.current.omitted).toBe(7);
  });
});

describe('a screen that leaves the board', () => {
  const answer = async (reads: ReturnType<typeof useTokenReads>, frameId: string, requestId: string) => {
    void reads.read(frameId);
    const said = { omitted: 40, unreadable: ['cdn.example'] };
    reads.answered({ type: 'tokens-read', requestId, tokens: [], ...said } as never);
    await vi.advanceTimersByTimeAsync(0);
  };

  it('takes what its page left out, or couldn’t read, off what the panel says', async () => {
    const { result } = renderHook(() => useTokenReads(inspectors, [frame]));
    await act(() => answer(result.current, 'a', 't1'));
    expect([result.current.omitted, result.current.unreadable]).toEqual([40, ['cdn.example']]);
    expect(result.current.parts).toHaveProperty('a');
    act(() => result.current.forget('a'));
    expect([result.current.omitted, result.current.unreadable]).toEqual([0, []]);
    expect(result.current.parts).toEqual({});
  });

  it('while its page was being read adds nothing', async () => {
    const { result } = renderHook(() => useTokenReads(inspectors, []));
    await act(() => answer(result.current, 'a', 't1'));
    expect([result.current.omitted, result.current.unreadable]).toEqual([0, []]);
    expect(result.current.parts).toEqual({});
  });
});
