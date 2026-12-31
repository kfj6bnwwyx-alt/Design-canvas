// @vitest-environment happy-dom
// Verification across the addresses of one param route: each screen answers for its own page.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx, el, same } from '../model/editFixtures.ts';
import { editPagesFor, NO_ROUTES } from '../model/editPages.ts';
import { recordChange } from '../model/edits.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { renderHook } from './testRender.ts';
import { useVerification } from './useVerification.ts';
import { NO_SIBLING_SHOWS } from './verdict.ts';

const ORDERS = editPagesFor({ paths: [], patterns: ['/orders/:id'] });
const page = (n: number) => ({ id: `f${n}`, path: `/orders/${n}`, device: 'Laptop', x: 0, y: 0 }) as FrameModel;
const title = { ...el('a'), page: '/orders/1' } as ElementSnapshot;

/** `shows`: each screen's font size, or null where it has no such element. A reloaded one shows `fresh`. */
function setup(shows: Record<string, string | null>, routes = ORDERS, deployed = false, fresh = '20px') {
  const [t] = recordChange([], title, 'font-size', same('16px', '20px'), same('16px', '20px'), ctx(), null, 'f1');
  const sent = { [t.edit.id]: { ...t.edit, status: 'applied' as const } };
  const frames = Object.keys(shows).map((id) => page(Number(id.slice(1))));
  const connected = Object.fromEntries(frames.map((f) => [f.id, true]));
  const loads: Record<string, number> = {};
  const reload = vi.fn((id: string) => {
    loads[id] = (loads[id] ?? 0) + 1;
    shows[id] = fresh;
  });
  const asked: { frameId: string; sibling?: true }[] = [];
  const setStatus = vi.fn(async () => {});
  const restorePreview = vi.fn();
  const inspectors = {
    send: (frameId: string, msg: { requestId: string; sibling?: true }) => {
      asked.push({ frameId, ...(msg.sibling && { sibling: true }) });
      const size = shows[frameId];
      const reply = { type: 'measured', requestId: msg.requestId, found: size !== null, styles: { 'font-size': size } };
      queueMicrotask(() => hook.result.current.answered(reply as never));
    },
  } as unknown as Inspectors;
  const edits = [t];
  const hook = renderHook(() =>
    useVerification({
      edits,
      sent,
      frames,
      connected,
      inspectors,
      declares: () => true,
      learned: 0,
      setStatus,
      clearPreview: vi.fn(),
      restorePreview,
      readTokens: async () => null,
      pages: { loads: (id) => loads[id] ?? 0, inUse: () => false, reload },
      routes,
      deployed,
    }),
  );
  return { asked, reload, setStatus, restorePreview, id: t.edit.id, now: () => hook.result.current };
}

const run = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('verification on a param route', () => {
  it('verifies at its own address and says where else it shows, asking the others as siblings', async () => {
    const h = setup({ f1: '20px', f2: '20px', f3: null });
    await run(3000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(h.id, 'verified', undefined);
    expect(h.now().siblings(h.id)).toEqual({ also: ['/orders/2'], without: ['/orders/3'], still: [] });
    expect(h.asked).toContainEqual({ frameId: 'f1' });
    expect(h.asked).toContainEqual({ frameId: 'f2', sibling: true });
    expect(h.reload).not.toHaveBeenCalled();
  });

  it('gives another address that never loaded again its one reload, and does not fail for it', async () => {
    const h = setup({ f1: '20px', f2: '16px' }, ORDERS, false, '16px');
    await run(12_000);
    expect(h.reload).toHaveBeenCalledExactlyOnceWith('f2');
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(h.id, 'verified', undefined);
    expect(h.now().siblings(h.id)?.still).toEqual([{ page: '/orders/2', value: 'font-size 16px' }]);
  });

  it('fails at its own address however many others show it, saying nothing of what was done to them', async () => {
    const h = setup({ f1: '16px', f2: '20px' }, ORDERS, false, '16px');
    await run(20_000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(h.id, 'failed', expect.stringContaining('16px'));
    expect(h.now().siblings(h.id)?.also).toEqual(['/orders/2']);
  });

  it('is verified by another address when its own is not open', async () => {
    const h = setup({ f2: '20px', f3: null });
    await run(3000);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(h.id, 'verified', undefined);
  });

  it('is held, never failed, when only others are open and none shows it', async () => {
    const h = setup({ f2: '16px', f3: null }, ORDERS, false, '16px');
    await run(25_000);
    expect(h.setStatus).not.toHaveBeenCalled();
    expect(h.now().heldReason(h.id)).toBe(NO_SIBLING_SHOWS);
    expect(h.now().elementGone(h.id)).toBe(false);
  });

  it('waits for a deploy rather than being held, with its preview back', async () => {
    const h = setup({ f2: '16px' }, ORDERS, true);
    await run(5000);
    expect(h.now().heldReason(h.id)).toBeUndefined();
    expect(h.restorePreview).toHaveBeenCalledOnce();
    expect(h.reload).not.toHaveBeenCalled();
  });
});

describe('verification where no routes were read', () => {
  it('asks only its own address, and waits while that is not open, as before', async () => {
    const own = setup({ f1: '20px', f2: '16px' }, NO_ROUTES);
    await run(0);
    expect(own.asked).toEqual([{ frameId: 'f1' }]);
    expect(own.setStatus).toHaveBeenCalledExactlyOnceWith(own.id, 'verified', undefined);
    expect(own.now().siblings(own.id)).toBeUndefined();
    const none = setup({ f2: '20px' }, NO_ROUTES);
    await run(20_000);
    expect(none.asked).toEqual([]);
    expect(none.setStatus).not.toHaveBeenCalled();
  });
});
