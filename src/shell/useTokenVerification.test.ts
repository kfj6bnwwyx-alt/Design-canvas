// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edit } from '../shared/edit.ts';
import type { LiveToken } from '../shared/tokens.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { ctx } from './editFixtures.ts';
import { renderHook } from './testRender.ts';
import { recordToken } from './tokenEdits.ts';
import { useVerification } from './useVerification.ts';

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
function setup(shows: Record<string, string | null>, frames = [frame('f1'), frame('v', 'f1')]) {
  const setStatus = vi.fn(async () => {});
  const clearPreview = vi.fn();
  const restorePreview = vi.fn();
  const asked: string[] = [];
  const readTokens = vi.fn(async (frameId: string): Promise<LiveToken[] | null> => {
    asked.push(frameId);
    const value = shows[frameId];
    return value === null || value === undefined ? null : [{ name: '--brand', value }];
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
    }),
  );
  return { setStatus, clearPreview, restorePreview, asked };
}

const run = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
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
