// @vitest-environment happy-dom
import { act as run } from 'react';
import { describe, expect, it } from 'vitest';
import { renderHook } from './testRender.ts';
import { useBusyAction } from './useBusyAction.ts';

describe('useBusyAction', () => {
  it('is busy while it runs, and says it worked', async () => {
    const { result } = renderHook(() => useBusyAction());
    let finish = () => {};
    let outcome: Promise<boolean> = Promise.resolve(false);
    run(() => {
      outcome = result.current.act(() => new Promise<void>((resolve) => (finish = resolve)));
    });
    expect(result.current.busy).toBe(true);
    await run(async () => {
      finish();
      await outcome;
    });
    expect(await outcome).toBe(true);
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('says what went wrong, and clears it on the next try', async () => {
    const { result } = renderHook(() => useBusyAction());
    let worked = true;
    await run(async () => {
      worked = await result.current.act(() => Promise.reject(new Error('refused')));
    });
    expect(worked).toBe(false);
    expect(result.current.error).toBe('refused');
    await run(async () => {
      await result.current.act(() => Promise.resolve());
    });
    expect(result.current.error).toBe('');
  });

  it('falls back for something thrown with no message', async () => {
    const { result } = renderHook(() => useBusyAction('Could not post'));
    await run(async () => {
      await result.current.act(() => Promise.reject('nope'));
    });
    expect(result.current.error).toBe('Could not post');
  });
});
