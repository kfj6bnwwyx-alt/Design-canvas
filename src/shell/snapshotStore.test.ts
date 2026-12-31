import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import type { FrameOrigins } from './frameOrigins.ts';
import { snapshotDelay } from './snapshotDelay.ts';
import { SnapshotStore } from './snapshotStore.ts';

const origins = { app: 'http://localhost:4501', draft: 'http://localhost:4502' } as FrameOrigins;
/** What a screen is told as its page is ready: keep them, putting each off by its own moment. */
const keep = { type: 'keep-snapshots', delay: snapshotDelay('f1', false) } as const;
const page = { type: 'page-snapshot', url: 'http://localhost:4501/a', html: '<p>a</p>', scrollY: 0 } as const;

/** A server that keeps snapshots, with an app that's up until `down` is set. */
function fakeServer() {
  const state = { up: true, puts: 0, bodies: [] as string[], times: [] as number[] };
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/app')) return Response.json({ up: state.up });
    if (init?.method === 'PUT') {
      state.puts++;
      state.bodies.push(String(init.body));
      state.times.push(Date.now());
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

  it('says which screens a snapshot covers', () => {
    const store = new SnapshotStore(fakeServer().fetchFn, () => 0, 0);
    const heard = vi.fn();
    store.subscribe(heard);
    store.setShowing('f1', true);
    expect([store.covers('f1'), store.covers('f2')]).toEqual([true, false]);
    store.setShowing('f1', false);
    expect(store.covers('f1')).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('tells a screen to keep snapshots once its page is ready, and saves what it sends', async () => {
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    expect(sent).toEqual([keep]);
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
    expect(sent).toEqual([keep, { type: 'stop-snapshots' }]);
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(0);
  });

  it('knows when the app came back after being down, which no live screen has to tell it', () => {
    const { fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now, 0);
    expect(store.cameBackAt()).toBeNull();
    store.setAppUp(true);
    expect(store.cameBackAt()).toBeNull();
    store.setAppUp(false);
    expect(store.isAppUp()).toBe(false);
    now = 130_000;
    store.setAppUp(true);
    expect(store.isAppUp()).toBe(true);
    expect(store.cameBackAt()).toBe(130_000);
  });

  it('marks a page whose snapshot differs from its last at the same width, for the screens resting at others', async () => {
    const { fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    await ready(store, []);
    store.save('f1', page, origins.app, origins, 1280);
    expect(store.changes.at('/a')).toBeNull();
    store.save('f1', { ...page, html: '<p>b</p>' }, origins.app, origins, 1280);
    expect(store.changes.at('/a')).toBe(100_000);
  });

  it('tells its screens to keep them again once the app is back, without their page reloading', async () => {
    const { state, fetchFn } = fakeServer();
    let now = 100_000;
    const store = new SnapshotStore(fetchFn, () => now, 0);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    store.setAppUp(false);
    store.setAppUp(true);
    expect(sent).toEqual([keep, { type: 'stop-snapshots' }, keep]);
    now += 60_000;
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(1);
  });

  it('tells a screen with none sent for 20 s, since it was first kept or last sent one, to put them off less', async () => {
    vi.useFakeTimers({ now: 100_000 });
    const { fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, Date.now, 0);
    const sent: ShellMessage[] = [];
    const reload = async () => {
      store.pageReady('f1', origins.app, origins, (m) => sent.push(m));
      await vi.advanceTimersByTimeAsync(10);
      return sent.at(-1);
    };
    expect(await reload()).toEqual(keep);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await reload()).toEqual(keep);
    await vi.advanceTimersByTimeAsync(6000);
    const overdue = { type: 'keep-snapshots', delay: snapshotDelay('f1', true) };
    expect(await reload()).toEqual(overdue);
    store.save('f1', { ...page, status: 200 }, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(10);
    expect(await reload()).toEqual(keep);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await reload()).toEqual(overdue);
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

  describe('a screen that reloads again and again, as under an edit-reload loop', () => {
    /** Reload every `every` ms for `secs`, its page sending a snapshot of each load 3 s in, with its load's status. */
    async function reloading(every: number, secs: number) {
      vi.useFakeTimers({ now: 100_000 });
      const { state, fetchFn } = fakeServer();
      const store = new SnapshotStore(fetchFn, Date.now, 5000);
      for (let k = 0, at = 0; at < secs * 1000; k++, at += every) {
        store.pageReady('f1', origins.app, origins, () => {});
        await vi.advanceTimersByTimeAsync(3000);
        store.save('f1', { ...page, html: `<p>R${k}</p>`, status: 200 }, origins.app, origins, 1280);
        await vi.advanceTimersByTimeAsync(every - 3000);
      }
      const shown = (i: number) => Number(/R(\d+)/.exec(state.bodies[i])?.[1]);
      return { state, shown };
    }

    it.each([4000, 8000, 12_000])(
      'still gets one about every 20 s, the newest, the first promptly (every %i ms)',
      async (every) => {
        const { state, shown } = await reloading(every, 120);
        expect(state.times[0] - 100_000).toBeLessThanOrEqual(8100);
        expect(state.puts).toBeGreaterThanOrEqual(5);
        for (let i = 1; i < state.puts; i++) {
          expect(state.times[i] - state.times[i - 1]).toBeLessThanOrEqual(every + 21_000);
          expect(shown(i)).toBeGreaterThan(shown(i - 1));
        }
      },
    );
  });

  it("sends a snapshot in its hold though its screen reloads, when it carries its own load's status", async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', { ...page, status: 200 }, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(1000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(5000);
    expect(state.puts).toBe(1);
  });

  it("doesn't count one it dropped as sent: the newer load's goes as soon as its own hold is over", async () => {
    vi.useFakeTimers({ now: 100_000 });
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, Date.now, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', page, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(1000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(2000);
    store.save('f1', { ...page, html: '<p>newer</p>' }, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(5100);
    expect(state.puts).toBe(1);
    expect(state.bodies[0]).toContain('newer');
  });

  it("sends the newer load's, though the older's check of the app comes back after it went into its hold", async () => {
    vi.useFakeTimers({ now: 100_000 });
    const { state, fetchFn } = fakeServer();
    let answer: (() => void) | null = null;
    let slowNext = false;
    const slow = (async (url: string, init?: RequestInit) => {
      if (url.endsWith('/app') && slowNext) {
        slowNext = false;
        await new Promise<void>((r) => (answer = r));
      }
      return fetchFn(url, init);
    }) as typeof fetch;
    const store = new SnapshotStore(slow, Date.now, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', page, origins.app, origins, 1280);
    slowNext = true;
    await vi.advanceTimersByTimeAsync(5100);
    expect(answer).not.toBeNull();
    store.pageReady('f1', origins.app, origins, () => {});
    store.save('f1', { ...page, html: '<p>newer</p>' }, origins.app, origins, 1280);
    (answer as (() => void) | null)?.();
    await vi.advanceTimersByTimeAsync(5100);
    expect(state.puts).toBe(1);
    expect(state.bodies[0]).toContain('newer');
  });

  it('never sends what a screen had on its way once it was taken off, though it comes back (undo)', async () => {
    vi.useFakeTimers();
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 5000);
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(10);
    store.save('f1', { ...page, status: 200 }, origins.app, origins, 1280);
    await vi.advanceTimersByTimeAsync(1000);
    store.screenGone('f1');
    store.pageReady('f1', origins.app, origins, () => {});
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state.puts).toBe(0);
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

  describe('takeNow', () => {
    it('asks the screen and keeps what it sends at once, ahead of the hold and the spacing', async () => {
      const { state, fetchFn } = fakeServer();
      const store = new SnapshotStore(fetchFn, () => 100_000, 60_000);
      const sent: ShellMessage[] = [];
      await ready(store, sent);
      // One was just sent: the next of the usual ones would wait out the spacing and the hold.
      store.save('f1', page, origins.app, origins, 1280);
      const asked = store.takeNow('f1');
      expect(sent.at(-1)).toEqual({ type: 'snapshot-now' });
      store.save('f1', { ...page, fresh: true }, origins.app, origins, 1280);
      expect(await asked).toBe(true);
      expect(state.puts).toBe(1);
    });

    it('says no for a screen that keeps none, the app being down, or a page that never answers', async () => {
      vi.useFakeTimers();
      const { fetchFn } = fakeServer();
      const store = new SnapshotStore(fetchFn, () => 100_000, 0);
      expect(await store.takeNow('nobody')).toBe(false);
      const sent: ShellMessage[] = [];
      store.pageReady('f1', origins.app, origins, (m) => sent.push(m));
      await vi.advanceTimersByTimeAsync(10);
      const slow = store.takeNow('f1', 1000);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await slow).toBe(false);
      store.setAppUp(false);
      expect(await store.takeNow('f1')).toBe(false);
    });
  });
});

describe('a screen taken off the board and brought back', () => {
  it('sends its first snapshot at once, not 20 s after the last it sent before', async () => {
    const { state, fetchFn } = fakeServer();
    const store = new SnapshotStore(fetchFn, () => 100_000, 0);
    const sent: ShellMessage[] = [];
    await ready(store, sent);
    store.save('f1', page, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(1);
    store.forget('f1');
    await ready(store, sent);
    store.save('f1', { ...page, html: '<p>b</p>' }, origins.app, origins, 1280);
    await flush();
    expect(state.puts).toBe(2);
  });

  it('is not waited on for a snapshot asked for as it went', async () => {
    const store = new SnapshotStore(fakeServer().fetchFn, () => 100_000, 0);
    await ready(store, []);
    const kept = store.takeNow('f1', 60_000);
    store.forget('f1');
    expect(await kept).toBe(false);
  });
});
