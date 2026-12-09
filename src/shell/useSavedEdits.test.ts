// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { formatEditId, recordChange, type TrackedEdit } from './edits.ts';
import { EDITS_VERSION, heldEdits, holdEdits, withHeld } from './savedEdits.ts';
import { renderHook } from './testRender.ts';
import { useSavedEdits } from './useSavedEdits.ts';

const el = {
  id: 'p1',
  selector: '.h',
  classes: 'h',
  text: 'Hi',
  html: '<div class="h">Hi</div>',
  page: '/',
} as ElementSnapshot;
const made = (n: number, to = '4px') => {
  const ctx = { framework: 'react' as const, css: 'none' as const, idFor: () => formatEditId(n, 'tst0') };
  return recordChange([], el, 'gap', { from: '0px', to }, { from: '0px', to }, ctx, null, 'f1')[0];
};
const TARGET = 'http://app.test';

/** A server that keeps what it is sent, as the canvas's does. */
function project(start: TrackedEdit[] = []) {
  const state = { saved: start.length ? { version: EDITS_VERSION, edits: start } : null, puts: 0 };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'PUT') {
        state.puts++;
        state.saved = JSON.parse(init.body ?? 'null');
      }
      return { ok: true, json: async () => state.saved } as Response;
    }),
  );
  return state;
}

const settle = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

function open() {
  return renderHook(() => {
    const [edits, setEdits] = useState<TrackedEdit[]>([]);
    useSavedEdits(TARGET, edits, setEdits);
    return { edits, setEdits };
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('withHeld', () => {
  it('puts what the browser held over the project’s edit of the same id, and keeps the rest', () => {
    const [a, b, later] = [made(1), made(2), made(2, '8px')];
    expect(withHeld([a, b], [later])).toEqual([a, later]);
  });
});

describe('useSavedEdits', () => {
  it('loads the project’s edits, and writes nothing while they are unchanged', async () => {
    const server = project([made(1)]);
    const { result } = open();
    await settle(1000);
    expect(result.current.edits.map((e) => e.edit.id)).toEqual([made(1).edit.id]);
    expect(server.puts).toBe(0);
  });

  it('saves a change to the project, and an empty list too, so a discarded edit is gone for everyone', async () => {
    const server = project();
    const { result } = open();
    await settle();
    act(() => result.current.setEdits([made(1)]));
    await settle(400);
    expect(server.saved?.edits).toHaveLength(1);
    act(() => result.current.setEdits([]));
    await settle(400);
    expect(server.saved?.edits).toEqual([]);
  });

  it('sends what the browser held (an earlier version’s edits, or ones not sent as the page went), then lets go of it', async () => {
    holdEdits(TARGET, [made(7)]);
    const server = project([made(1)]);
    const { result } = open();
    await settle();
    expect(result.current.edits.map((e) => e.edit.id)).toEqual([made(1).edit.id, made(7).edit.id]);
    await settle(400);
    expect(server.saved?.edits).toHaveLength(2);
    expect(heldEdits(TARGET)).toEqual([]);
  });

  it('holds what was not sent yet when the page goes', async () => {
    project();
    const { result } = open();
    await settle();
    act(() => result.current.setEdits([made(3)]));
    window.dispatchEvent(new Event('pagehide'));
    expect(heldEdits(TARGET).map((e) => e.edit.id)).toEqual([made(3).edit.id]);
  });
});
