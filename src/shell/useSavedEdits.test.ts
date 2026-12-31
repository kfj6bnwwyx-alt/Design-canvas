// @vitest-environment happy-dom
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatEditId, recordChange, type TrackedEdit } from '../model/edits.ts';
import { EDITS_VERSION, withHeld } from '../model/savedEditsParse.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { TRACKED_REVISION } from '../shared/trackedEdits.ts';
import { heldEdits, holdEdits } from './savedEdits.ts';
import { renderHook } from './testRender.ts';
import { useChanges } from './useChanges.ts';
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

const listeners = vi.hoisted(() => new Set<(data: unknown) => void>());
vi.mock('./serverEvents.ts', async () => {
  const { useEffect } = await import('react');
  return {
    useServerEvent: (_event: string, handler: (data: unknown) => void) =>
      useEffect(() => {
        listeners.add(handler);
        return () => {
          listeners.delete(handler);
        };
      }),
  };
});

/** A server that keeps what it is sent on a new revision, and holds back a save built on another, as the canvas's does. */
function project(start: TrackedEdit[] = []) {
  const state = {
    saved: start.length ? { version: EDITS_VERSION, edits: start } : null,
    puts: 0,
    revision: 1,
    /** Tell every tab of the list kept now. */
    announce: () => {
      for (const l of [...listeners]) l({ revision: String(state.revision) });
    },
  };
  const put = (text: string) => {
    const { base, ...body } = JSON.parse(text);
    if (base !== String(state.revision)) return { ok: false, status: 409, json: async () => ({ conflict: true }) };
    state.puts++;
    state.revision++;
    state.saved = body;
    return { ok: true, status: 200, json: async () => ({ ok: true, revision: String(state.revision) }) };
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'PUT') return put(init.body ?? 'null') as Response;
      const [text, revision] = [JSON.stringify(state.saved), String(state.revision)];
      return { ok: true, headers: new Headers({ [TRACKED_REVISION]: revision }), json: async () => JSON.parse(text) };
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
    const { latest, change } = useChanges(edits, setEdits);
    useSavedEdits(TARGET, { edits, setEdits, latest, adopt: (merged) => change(() => merged) });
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
    expect(withHeld([a, b], { edits: [later], known: [] })).toEqual([a, later]);
  });

  it('drops what the project had when the browser last was in step with it, and the browser no longer lists', () => {
    const [a, b, c] = [made(1), made(2), made(3)];
    // 1 and 2 were in the project; 1 was discarded here; 3 was made in another browser since.
    expect(withHeld([a, b, c], { edits: [b], known: [a.edit.id, b.edit.id] })).toEqual([c, b]);
    expect(withHeld([a], { edits: [], known: [a.edit.id] })).toEqual([]);
  });
});

describe('withHeld, holding the list it started from', () => {
  it('merges by property with what the project has since', () => {
    const [was, mine] = [made(1), made(1, '8px')];
    const theirs = { ...was, group: 'v1' };
    const [out] = withHeld([theirs], { edits: [mine], known: [was.edit.id], base: [was] });
    expect(out.group).toBe('v1');
    expect(out.edit.changes[0].to).toBe('8px');
  });
});

describe('two tabs', () => {
  const ids = (tab: ReturnType<typeof open>) => tab.result.current.edits.map((e) => e.edit.id);
  const other = (n: number, selector: string) => {
    const t = made(n);
    return { ...t, edit: { ...t.edit, element: { ...t.edit.element, selector } } } as TrackedEdit;
  };

  it('keep both edits when each saves without having heard of the other', async () => {
    const server = project();
    const [one, two] = [open(), open()];
    await settle();
    act(() => one.result.current.setEdits([other(1, '.a')]));
    act(() => two.result.current.setEdits([other(2, '.b')]));
    await settle(1000);
    expect(server.saved?.edits.map((e) => e.edit.id).sort()).toEqual([made(1).edit.id, made(2).edit.id]);
    server.announce();
    await settle();
    expect(ids(one)).toEqual(ids(two));
    expect(ids(one)).toHaveLength(2);
    // Told of it, neither has anything more to say.
    const { puts } = server;
    await settle(1000);
    expect(server.puts).toBe(puts);
  });

  it('do not bring back an edit the other discarded', async () => {
    const server = project([other(1, '.a')]);
    const [one, two] = [open(), open()];
    await settle();
    act(() => one.result.current.setEdits([]));
    await settle(1000);
    // This one never heard, and makes an edit of its own.
    act(() => two.result.current.setEdits((list) => [...list, other(2, '.b')]));
    await settle(1000);
    expect(server.saved?.edits.map((e) => e.edit.id)).toEqual([made(2).edit.id]);
    expect(ids(two)).toEqual([made(2).edit.id]);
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
    expect(heldEdits(TARGET)).toBeNull();
  });

  it('holds what was not sent yet when the page goes', async () => {
    project();
    const { result } = open();
    await settle();
    act(() => result.current.setEdits([made(3)]));
    window.dispatchEvent(new Event('pagehide'));
    expect(heldEdits(TARGET)?.edits.map((e) => e.edit.id)).toEqual([made(3).edit.id]);
  });

  it('keeps a discard made as the page went, so a reload before it was saved does not bring the edit back', async () => {
    const server = project([made(1)]);
    const first = open();
    await settle();
    act(() => first.result.current.setEdits([]));
    window.dispatchEvent(new Event('pagehide'));
    first.unmount();

    const second = open();
    await settle();
    expect(second.result.current.edits).toEqual([]);
    await settle(400);
    expect(server.saved?.edits).toEqual([]);
    expect(heldEdits(TARGET)).toBeNull();
  });
});
