// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { useRequests } from './useRequests.ts';

describe('useRequests', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const hook = () => renderHook(() => useRequests<{ requestId: string; value: number }>('q', 1000)).result;

  it('matches each answer to its question, by a new id each time', async () => {
    const r = hook();
    const ids: string[] = [];
    const first = r.current.ask((id) => ids.push(id));
    const second = r.current.ask((id) => ids.push(id));
    expect(ids).toEqual(['q1', 'q2']);
    r.current.answered({ requestId: 'q2', value: 2 });
    r.current.answered({ requestId: 'q1', value: 1 });
    expect(await first).toEqual({ requestId: 'q1', value: 1 });
    expect(await second).toEqual({ requestId: 'q2', value: 2 });
  });

  it('gives up with null when no answer comes, and ignores one that comes late', async () => {
    const r = hook();
    const asked = r.current.ask(() => {});
    vi.advanceTimersByTime(1000);
    expect(await asked).toBeNull();
    expect(() => r.current.answered({ requestId: 'q1', value: 1 })).not.toThrow();
  });
});
