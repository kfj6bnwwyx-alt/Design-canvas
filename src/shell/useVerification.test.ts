// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Edit, EditStatus } from '../shared/edit.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { renderHook } from './testRender.ts';
import { useVerification } from './useVerification.ts';

const frame = { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 } as FrameModel;
const FRAMES = [frame];
const CONNECTED = { f1: true };
const WANT = '20px';

const tracked = (to = WANT): TrackedEdit =>
  recordChange([], el('a'), 'font-size', same('16px', to), same('16px', to), ctx(), null, 'f1')[0];

const sentAs = (t: TrackedEdit, status: EditStatus): Record<string, Edit> => ({ [t.edit.id]: { ...t.edit, status } });

interface Measure {
  type: 'measure';
  requestId: string;
}

function setup(edit: TrackedEdit, firstStatus: EditStatus = 'applied', showing: string | null = WANT) {
  let edits = [edit];
  let sent = sentAs(edit, firstStatus);
  /** What the page answers: its font size, or nothing found. */
  let shows = showing;
  const asked: string[] = [];
  const setStatus = vi.fn(async () => {});
  const clearPreview = vi.fn();
  const restorePreview = vi.fn();
  const inspectors = {
    send: (_frameId: string, msg: Measure) => {
      asked.push(msg.requestId);
      const styles = { 'font-size': shows ?? '' };
      queueMicrotask(() =>
        hook.result.current({ type: 'measured', requestId: msg.requestId, found: shows !== null, styles } as never),
      );
    },
  } as unknown as Inspectors;
  const hook = renderHook(() =>
    useVerification({
      edits,
      sent,
      frames: FRAMES,
      connected: CONNECTED,
      inspectors,
      declares: () => true,
      learned: 0,
      setStatus,
      clearPreview,
      restorePreview,
      readTokens: async () => null,
    }),
  );
  return {
    asked,
    setStatus,
    clearPreview,
    restorePreview,
    /** The server says where the edit it was sent stands. */
    status(status: EditStatus, as = edits[0]) {
      sent = sentAs(as, status);
      hook.rerender();
    },
    /** The edit changes here, which leaves it different from what Claude got. */
    changeEdit(next: TrackedEdit) {
      edits = [next];
      hook.rerender();
    },
    pageShows(value: string | null) {
      shows = value;
    },
  };
}

/** Let whatever's waiting on replies and timers go on, for this long. */
const run = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useVerification', () => {
  it('reports verified once the page shows what was asked for, with its preview gone', async () => {
    const h = setup(tracked());
    await run();
    expect(h.clearPreview).toHaveBeenCalledOnce();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
    expect(h.restorePreview).not.toHaveBeenCalled();
  });

  it('checks again when Claude applies an edit after a resend', async () => {
    const h = setup(tracked());
    await run();
    expect(h.setStatus).toHaveBeenCalledTimes(1);
    const firstChecks = h.asked.length;

    // A verified edit is sent again, and Claude says it applied it again.
    h.status('pending');
    await run();
    h.pageShows('18px');
    h.status('applied');
    await run();

    expect(h.asked.length).toBeGreaterThan(firstChecks);
    await run(11_000);
    expect(h.setStatus).toHaveBeenLastCalledWith(expect.any(String), 'failed', expect.stringContaining('18px'));
  });

  it('checks again after a check that stopped because the edit moved on', async () => {
    const h = setup(tracked(), 'applied', '18px');
    await run();
    expect(h.setStatus).not.toHaveBeenCalled();

    h.status('pending');
    await run(500);
    expect(h.restorePreview).toHaveBeenCalledOnce();
    expect(h.setStatus).not.toHaveBeenCalled();

    h.pageShows(WANT);
    h.status('applied');
    await run();
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'verified', undefined);
  });

  it('keeps measuring while the app reloads, then gives up and shows the preview again', async () => {
    const h = setup(tracked(), 'applied', null);
    await run(500);
    expect(h.setStatus).not.toHaveBeenCalled();
    const early = h.asked.length;
    await run(11_000);
    expect(h.asked.length).toBeGreaterThan(early);
    expect(h.setStatus).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      'failed',
      expect.stringMatching(/^element not found on \/ \(.*dialog or menu.*resend\)$/),
    );
    expect(h.restorePreview).toHaveBeenCalledOnce();
  });

  it("doesn't start on an edit changed since it was sent", async () => {
    const edit = tracked();
    const h = setup(edit, 'pending');
    h.changeEdit(tracked('24px'));
    h.status('applied', edit);
    await run();
    expect(h.asked).toEqual([]);
    expect(h.setStatus).not.toHaveBeenCalled();
  });
});
