import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { SnapshotStore } from './snapshotStore.ts';

const origins = { app: 'http://localhost:4501', draft: 'http://localhost:4502' } as FrameOrigins;
const page = { type: 'page-snapshot', url: 'http://localhost:4501/a', html: '<p>a</p>', scrollY: 0 } as const;

/** A server that keeps snapshots, with an app that's up until `down` is set. */
function fakeServer() {
  const state = { up: true, puts: 0 };
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/app')) return Response.json({ up: state.up });
    if (init?.method === 'PUT') {
      state.puts++;
      return Response.json({ id: 's1', page: '/a', width: 1280, takenAt: 1, scrollY: 0 });
    }
    return Response.json({ on: true, snapshots: [] });
  });
  return { state, fetchFn: fetchFn as unknown as typeof fetch };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

async function ready(store: SnapshotStore, sent: ShellMessage[], frameId = 'f1') {
  store.pageReady(frameId, origins.app, origins, (m) => sent.push(m));
  await settle();
  await settle();
}

describe('SnapshotStore', () => {
  afterEach(() => vi.useRealTimers());

  it('tells a screen to keep snapshots once its page is ready, and saves what it sends', async () => {
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    expect(sent).toEqual([{ type: 'keep-snapshots' }]);
    store.save('f1', page, origins.app, origins, 1280);
    await settle();
    expect(state.puts).toBe(1);
  });

  it('tells its screens to stop once the app is down, and saves nothing they send after', async () => {
    const { state, fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    store.setAppUp(true);
    store.setAppUp(false);
    expect(sent).toEqual([{ type: 'keep-snapshots' }, { type: 'stop-snapshots' }]);
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await settle();
    expect(state.puts).toBe(0);
  });

  it("saves again once the app is back and the screen's page is ready again", async () => {
    const { state, fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    store.setAppUp(false);
    store.setAppUp(true);
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await settle();
    expect(state.puts).toBe(0); // The page that was open while it was down isn't trusted.
    await ready(store, sent);
    store.save('f1', page, origins.app, origins, 1280);
    await settle();
    expect(state.puts).toBe(1);
  });

  it('saves nothing from a screen it never told to keep them', async () => {
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000);
    await ready(store, [], 'f1');
    store.save('other', page, origins.app, origins, 1280);
    await settle();
    expect(state.puts).toBe(0);
  });

  it('reads the list again once the app is down, so a snapshot deleted since shows as none', async () => {
    const info = { id: 's1', page: '/a', width: 1280, takenAt: 1, scrollY: 0 };
    let listed = [info];
    const fetchFn = (async (url: string) =>
      url.endsWith('/app')
        ? Response.json({ up: true })
        : Response.json({ on: true, snapshots: listed })) as unknown as typeof fetch;
    const store = new SnapshotStore(fetchFn, () => 100_000);
    await store.load();
    expect(store.frame('/a', 1280).snapshot).toEqual(info);
    listed = [];
    store.setAppUp(false);
    await settle();
    await settle();
    expect(store.frame('/a', 1280).snapshot).toBeNull();
  });

  it('asks whether the app is up while snapshots are kept, even before there are any', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000);
    const sent: ShellMessage[] = [];
    const stop = store.subscribe(() => {});
    store.pageReady('f1', origins.app, origins, (m) => sent.push(m));
    await vi.advanceTimersByTimeAsync(10);
    state.up = false;
    await vi.advanceTimersByTimeAsync(2100);
    expect(sent.at(-1)).toEqual({ type: 'stop-snapshots' });
    stop();
  });
});
