import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { SnapshotStore } from './snapshotStore.ts';

const origins = { app: 'http://localhost:4501', draft: 'http://localhost:4502' } as FrameOrigins;
const page = { type: 'page-snapshot', url: 'http://localhost:4501/a', html: '<p>a</p>', scrollY: 0 } as const;

/** A server that keeps snapshots, with an app that's up until `down` is set. */
function fakeServer() {
  const state = { up: true, puts: 0, bodies: [] as string[] };
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/app')) return Response.json({ up: state.up });
    if (init?.method === 'PUT') {
      state.puts++;
      state.bodies.push(String(init.body));
      return Response.json({ id: 's1', page: '/a', width: 1280, takenAt: 1, scrollY: 0 });
    }
    return Response.json({ on: true, snapshots: [] });
  });
  return { state, fetchFn: fetchFn as unknown as typeof fetch };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
/** Past the store's hold of 0 in these tests, its check of the app, and the save. */
const flush = async () => {
  for (let i = 0; i < 8; i++) await settle();
};

async function ready(store: SnapshotStore, sent: ShellMessage[], frameId = 'f1') {
  store.pageReady(frameId, origins.app, origins, (m) => sent.push(m));
  await settle();
  await settle();
}

describe('SnapshotStore', () => {
  afterEach(() => vi.useRealTimers());

  it('tells a screen to keep snapshots once its page is ready, and saves what it sends', async () => {
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    expect(sent).toEqual([{ type: 'keep-snapshots' }]);
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(1);
  });

  it('tells its screens to stop once the app is down, and saves nothing they send after', async () => {
    const { state, fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now, 0);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    store.setAppUp(true);
    store.setAppUp(false);
    expect(sent).toEqual([{ type: 'keep-snapshots' }, { type: 'stop-snapshots' }]);
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(0);
  });

  it('tells its screens to keep them again once the app is back, without their page reloading', async () => {
    const { state, fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now, 0);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    store.setAppUp(false);
    store.setAppUp(true);
    expect(sent).toEqual([{ type: 'keep-snapshots' }, { type: 'stop-snapshots' }, { type: 'keep-snapshots' }]);
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(1);
  });

  it('saves nothing from a screen it never told to keep them', async () => {
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    await ready(store, [], 'f1');
    store.save('other', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(0);
  });

  it('reads the list again once the app is down, so a snapshot deleted since shows as none', async () => {
    const info = { id: 's1', page: '/a', width: 1280, takenAt: 1, scrollY: 0 };
    let listed = [info];
    const fetchFn = (async (url: string) =>
      url.endsWith('/app')
        ? Response.json({ up: true })
        : Response.json({ on: true, snapshots: listed })) as unknown as typeof fetch;
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    await store.load();
    expect(store.frame('/a', 1280).snapshot).toEqual(info);
    listed = [];
    store.setAppUp(false);
    await settle();
    await settle();
    expect(store.frame('/a', 1280).snapshot).toBeNull();
  });

  it('holds a snapshot a few seconds, and drops it if the app went down meanwhile, even for a moment', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.setAppUp(true);
    store.save('f1', page, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(1000);
    store.setAppUp(false);
    store.setAppUp(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(state.puts).toBe(0);
  });

  it('drops a held snapshot when the server says the app is down as the hold ends', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', page, origins.app, origins, 1280);
    state.up = false;
    await vi.advanceTimersByTimeAsync(5100);
    expect(state.puts).toBe(0);
  });

  it('sends a held snapshot on once the hold is over and the app is still up', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', page, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(4900);
    expect(state.puts).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(state.puts).toBe(1);
  });

  it('asks whether the app is up while snapshots are kept, even before there are any', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    const sent: ShellMessage[] = [];
    const stop = store.subscribe(() => {});
    store.pageReady('f1', origins.app, origins, (m) => sent.push(m));
    await vi.advanceTimersByTimeAsync(10);
    state.up = false;
    await vi.advanceTimersByTimeAsync(2100);
    expect(sent.at(-1)).toEqual({ type: 'stop-snapshots' });
    stop();
  });

  describe('a snapshot that comes within 20 s of the last', () => {
    const at = (html: string) => ({ ...page, html });
    async function soon() {
      vi.useFakeTimers({ now: 100_000 });
      const { state, fetchFn } = fakeServer();
      const store = new SnapshotStore(fetchFn, Date.now, 0);
      store.pageReady('f1', origins.app, origins, () => {});
      await vi.advanceTimersByTimeAsync(10);
      store.save('f1', at('<p>first</p>'), origins.app, origins, 1280);
      await vi.advanceTimersByTimeAsync(10);
      expect(state.puts).toBe(1);
      await vi.advanceTimersByTimeAsync(10_000);
      store.save('f1', at('<p>reloaded</p>'), origins.app, origins, 1280);
      await vi.advanceTimersByTimeAsync(2000);
      store.save('f1', at('<p>reloaded again</p>'), origins.app, origins, 1280);
      return { state, store };
    }

    it('is sent once the 20 s have passed, the newest of them, not dropped', async () => {
      const { state } = await soon();
      await vi.advanceTimersByTimeAsync(5000);
      expect(state.puts).toBe(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(state.puts).toBe(2);
      expect(state.bodies[1]).toContain('reloaded again');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(state.puts).toBe(2);
    });

    it('is dropped if the screen leaves the app meanwhile', async () => {
      const { state, store } = await soon();
      store.pageReady('f1', origins.draft, origins, () => {});
      await vi.advanceTimersByTimeAsync(60_000);
      expect(state.puts).toBe(1);
    });

    it('is dropped if the app goes down meanwhile, even once it is back', async () => {
      const { state, store } = await soon();
      store.setAppUp(false);
      store.setAppUp(true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(state.puts).toBe(1);
    });

    it('is dropped once the screen is taken off the board', async () => {
      const { state, store } = await soon();
      store.screenGone('f1');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(state.puts).toBe(1);
    });

    it("is dropped once the screen's page loads again: it never outlives the document it was taken from", async () => {
      const { state, store } = await soon();
      store.pageReady('f1', origins.app, origins, () => {});
      await vi.advanceTimersByTimeAsync(60_000);
      expect(state.puts).toBe(1);
    });

    it("gives way to the newer load's snapshot, which is what's sent once the 20 s have passed", async () => {
      const { state, store } = await soon();
      store.pageReady('f1', origins.app, origins, () => {});
      await vi.advanceTimersByTimeAsync(1000);
      store.save('f1', at('<p>newer load</p>'), origins.app, origins, 1280);
      await vi.advanceTimersByTimeAsync(4000);
      expect(state.puts).toBe(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(state.puts).toBe(2);
      expect(state.bodies[1]).toContain('newer load');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(state.puts).toBe(2);
    });
  });

  it('drops a snapshot in its hold once the screen is taken off the board, and saves nothing it sends after', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', page, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(1000);
    store.screenGone('f1');
    store.save('f1', page, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.puts).toBe(0);
  });

  it("drops a snapshot in its hold once the screen's page loads again", async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', page, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(1000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10_000);
    expect(state.puts).toBe(0);
  });

  it('sends the status its page was loaded with, as the screen says, and none when it says none', async () => {
    const { state, fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now, 0);
    await ready(store, []);
    store.save('f1', { ...page, status: 401 }, origins.app, origins, 1280);
    await flush();
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(JSON.parse(state.bodies[0]).status).toBe(401);
    expect(JSON.parse(state.bodies[1])).not.toHaveProperty('status');
  });
});
