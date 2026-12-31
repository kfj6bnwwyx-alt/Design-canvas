// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx } from '../model/editFixtures.ts';
import type { Pages } from '../model/reloadForCheck.ts';
import { recordToken } from '../model/tokenEdits.ts';
import type { Edit } from '../shared/edit.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { Inspectors } from './bridge.ts';
import { renderHook } from './testRender.ts';
import { sharedReads, useVerification } from './useVerification.ts';

const frame = (id: string, variantOf?: string): FrameModel =>
  ({
    id,
    path: '/',
    device: 'Laptop',
    x: 0,
    y: 0,
    ...(variantOf && { variant: { name: 'V', of: variantOf } }),
  }) as FrameModel;

const [token] = recordToken([], { name: '--brand', from: '#111111', to: '#ff0000' }, ctx());
const applied: Record<string, Edit> = { [token.edit.id]: { ...token.edit, status: 'applied' } };

/** What each screen says it computes: `shows` per screen id, null for a screen that doesn't answer. */
function setup(
  shows: Record<string, string | null>,
  frames = [frame('f1'), frame('v', 'f1')],
  declares: (f: FrameModel) => boolean = () => true,
  pages?: Pages,
) {
  const setStatus = vi.fn(async () => {});
  const clearPreview = vi.fn();
  const restorePreview = vi.fn();
  const asked: string[] = [];
  const readTokens = vi.fn(async (frameId: string): Promise<LiveToken[] | null> => {
    asked.push(frameId);
    const value = shows[frameId];
    if (value === null || value === undefined) return null;
    return value === '' ? [] : [{ name: '--brand', value }];
  });
  renderHook(() =>
    useVerification({
      edits: [token],
      sent: applied,
      frames,
      connected: Object.fromEntries(frames.map((f) => [f.id, true])),
      inspectors: { send: vi.fn() } as unknown as Inspectors,
      setStatus,
      clearPreview,
      restorePreview,
      readTokens,
      declares,
      learned: 0,
      pages,
    }),
  );
  return { setStatus, clearPreview, restorePreview, asked, readTokens };
}

const run = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('verifying a token edit where a screen never had the token', () => {
  it('checks only the screens whose page was seen to declare it, so a draft with its own CSS is not failed', async () => {
    const draft = frame('draft');
    const h = setup({ f1: '#ff0000', draft: null }, [frame('f1'), draft], (f) => f.id !== 'draft');
    await run();
    expect(h.asked).toEqual(['f1']);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(token.edit.id, 'verified', undefined);
  });

  it('waits, neither failing nor verifying, while no screen that declares it can be checked', async () => {
    const h = setup({ f1: '#ff0000' }, [frame('f1')], () => false);
    await run(12_000);
    expect(h.asked).toEqual([]);
    expect(h.clearPreview).not.toHaveBeenCalled();
    expect(h.setStatus).not.toHaveBeenCalled();
  });

  it('still fails a screen that did declare it and no longer does', async () => {
    const h = setup({ f1: '' }, [frame('f1')]);
    await run(11_000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(token.edit.id, 'failed', '--brand: not declared on the page');
  });
});

describe('sharedReads', () => {
  it('reads a screen once for every edit asking inside a round, and again after the round or a forget', async () => {
    const calls: string[] = [];
    let clock = 0;
    const reads = sharedReads(
      async (id) => {
        calls.push(id);
        return [];
      },
      () => clock,
    );
    await Promise.all([reads.read('a'), reads.read('a'), reads.read('b')]);
    expect(calls).toEqual(['a', 'b']);
    clock = 100;
    await reads.read('a');
    expect(calls).toEqual(['a', 'b']);
    reads.forget();
    await reads.read('a');
    expect(calls).toEqual(['a', 'b', 'a']);
    clock = 1000;
    await reads.read('a');
    expect(calls).toEqual(['a', 'b', 'a', 'a']);
  });
});

describe('verifying a token edit', () => {
  it('takes the preview off, reads the token in every screen, variants too, and verifies when each has the value, in any notation', async () => {
    const h = setup({ f1: 'rgb(255, 0, 0)', v: '#ff0000' });
    await run();
    expect(h.clearPreview).toHaveBeenCalledOnce();
    expect(h.asked).toEqual(['f1', 'v']);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(token.edit.id, 'verified', undefined);
  });

  it('fails, once the retries run out, naming what a screen has, and shows the preview again', async () => {
    const h = setup({ f1: '#ff0000', v: '#00ff00' });
    await run(11_000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      token.edit.id,
      'failed',
      '--brand: wanted #ff0000, got #00ff00',
    );
    expect(h.restorePreview).toHaveBeenCalled();
  });

  it('fails for a screen that gives no answer', async () => {
    const h = setup({ f1: '#ff0000', v: null });
    await run(11_000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(token.edit.id, 'failed', "--brand: a screen didn't answer");
  });

  it('waits while no screen is connected', async () => {
    const h = setup({}, []);
    await run(2_000);
    expect(h.clearPreview).not.toHaveBeenCalled();
    expect(h.setStatus).not.toHaveBeenCalled();
  });
});

describe('verifying a token edit in a page that never loaded again', () => {
  it('reloads each screen once, and verifies when the reloaded pages declare the new value', async () => {
    const shows: Record<string, string | null> = { f1: '#111111', v: '#111111' };
    const loads: Record<string, number> = { f1: 1, v: 1 };
    const reloaded: string[] = [];
    const h = setup(shows, [frame('f1'), frame('v', 'f1')], () => true, {
      loads: (id) => loads[id],
      inUse: () => false,
      reload: (id) => {
        reloaded.push(id);
        loads[id] += 1;
        shows[id] = '#ff0000';
      },
    });
    await run(12_000);
    expect(reloaded).toEqual(['f1', 'v']);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(token.edit.id, 'verified', undefined);
  });

  it('says the reloaded page still has the old value, and one in use is left and said so', async () => {
    const loads: Record<string, number> = { f1: 1, v: 1 };
    const reloaded: string[] = [];
    const h = setup({ f1: '#111111', v: '#111111' }, [frame('f1'), frame('v', 'f1')], () => true, {
      loads: (id) => loads[id],
      inUse: (id) => id === 'v',
      reload: (id) => {
        reloaded.push(id);
        loads[id] += 1;
      },
    });
    await run(25_000);
    expect(reloaded).toEqual(['f1']);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      token.edit.id,
      'failed',
      expect.stringMatching(
        /^--brand: wanted #ff0000, got #111111 \(the page was reloaded after the apply and still shows this\) \(the page hasn't reloaded since the apply, .*someone is using it/,
      ),
    );
  });
});
