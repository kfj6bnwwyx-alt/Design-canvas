// The board's last-seen snapshots, as the shell knows them (SPEC.md, "Last-seen snapshots"): which pages have one, at
// which width, whether the app is answering, and sending a screen's new one to the server. One for the page, like the
// shortcut gate: the inspector's messages save through it, and each screen reads its own part. Once the app is down,
// the screens it told to keep snapshots are told to stop, and nothing they send is saved, since a page left open after
// its dev server stopped shows a broken state, not the app; once it's back they're told to keep them again.

import type { InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { type SnapshotInfo, snapshotMatch } from '../shared/snapshots.ts';
import { type FrameOrigins, pagePath } from './frameOrigins.ts';
import { LIVE_GRACE, parseSnapshotList, saveWait } from './snapshots.ts';

const LIST = '/__canvas/api/snapshots';
const APP = '/__canvas/api/app';
/**
 * How long a snapshot is held before it's sent on. A page can turn to its error state in the seconds before the board
 * sees the app is down (it asks every `POLL`); a snapshot taken then is dropped if the app went down while it was held.
 */
const HOLD = 5000;
/** How often to ask whether the app is up, while snapshots are kept or there's one that could be shown. */
const POLL = 2000;

/** What one screen needs to know. The same object until something in it changes, so a screen redraws only then. */
export interface FrameSnapshot {
  snapshot: SnapshotInfo | null;
  appUp: boolean | null;
  upAt: number | null;
}

type Fetch = typeof fetch;

/** A snapshot on its way: what's sent, and what must not have changed meanwhile for it still to be sent. */
interface Pending {
  body: string;
  downs: number;
  load: number;
}

export class SnapshotStore {
  private loaded = false;
  /** The server's list has come. */
  private listed = false;
  private on = false;
  /** By page and width (`snapshotMatch`). */
  private readonly byPage = new Map<string, SnapshotInfo>();
  private readonly lastSaved = new Map<string, number>();
  /**
   * The newest snapshot of each screen that came too soon after its last, sent once it may be: the inspector sends a
   * page once, so one dropped would leave the old snapshot until the page changed again.
   */
  private readonly waitingToSend = new Map<string, Pending>();
  /**
   * How many times each screen's page has loaded (`pageReady`): a snapshot held, for its hold or till the 20 s pass,
   * is dropped once its screen loads a new document, so it's never judged by, or sent as if from, a later load.
   */
  private readonly loads = new Map<string, number>();
  /** Screens whose page was ready before the list came: told once it has. */
  private readonly waiting = new Map<string, () => void>();
  /** Screens told to keep snapshots, and how to tell them to stop. */
  private readonly keeping = new Map<string, (msg: ShellMessage) => void>();
  private appUp: boolean | null = null;
  private upAt: number | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly views = new Map<string, FrameSnapshot>();
  private poll: ReturnType<typeof setInterval> | null = null;
  private grace: ReturnType<typeof setTimeout> | null = null;

  /** How many times the app has been seen going down: a held snapshot is dropped if it changed while it was held. */
  private downs = 0;

  constructor(
    private readonly fetchFn: Fetch = (...args) => fetch(...args),
    private readonly now: () => number = Date.now,
    private readonly hold = HOLD,
  ) {}

  /** Read the list from the server, once. */
  load(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    this.loaded = true;
    return this.fetchFn(LIST)
      .then((res) => res.json())
      .then((body: unknown) => {
        const { on, snapshots } = parseSnapshotList(body);
        this.on = on;
        this.listed = true;
        for (const s of snapshots) this.keep(s);
        for (const tell of this.waiting.values()) if (on) tell();
        this.waiting.clear();
        this.changed();
        this.readApp();
      })
      .catch(() => {
        this.loaded = false; // The next screen to ask tries again.
      });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    void this.load();
    this.watchApp();
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.stopWatching();
    };
  };

  /** Newer than what's kept for its page and width, or the first. */
  private keep(s: SnapshotInfo): void {
    const match = snapshotMatch(s.page, s.width);
    const kept = this.byPage.get(match);
    if (!kept || kept.takenAt <= s.takenAt) this.byPage.set(match, s);
  }

  /** What a screen showing `path` at `width` needs, the same object while nothing in it changes. */
  frame(path: string, width: number): FrameSnapshot {
    const match = snapshotMatch(path, width);
    const next = { snapshot: this.byPage.get(match) ?? null, appUp: this.appUp, upAt: this.upAt };
    const last = this.views.get(match);
    if (last && last.snapshot === next.snapshot && last.appUp === next.appUp && last.upAt === next.upAt) return last;
    this.views.set(match, next);
    return next;
  }

  /** A screen's page is ready: if this board keeps snapshots, tell its inspector to take them. Only the app's pages. */
  pageReady(frameId: string, from: string, origins: FrameOrigins | null, send: (msg: ShellMessage) => void): void {
    this.loads.set(frameId, (this.loads.get(frameId) ?? 0) + 1);
    if (!origins || from !== origins.app) {
      this.keeping.delete(frameId);
      return;
    }
    const tell = () => {
      this.keeping.set(frameId, send);
      send({ type: 'keep-snapshots' });
    };
    if (this.listed) {
      if (this.on) tell();
      return;
    }
    this.waiting.set(frameId, tell);
    void this.load();
  }

  /** A screen was taken off the board: what it had on its way isn't sent, and nothing more is taken from it. */
  screenGone(frameId: string): void {
    this.keeping.delete(frameId);
    this.waiting.delete(frameId);
    this.loads.set(frameId, (this.loads.get(frameId) ?? 0) + 1);
  }

  /**
   * A screen's inspector sent its page: send it on, at most so often, if it's the app's page, this board keeps them,
   * the screen was told to keep them since its page was last ready, and the app isn't known to be down.
   */
  save(
    frameId: string,
    msg: Extract<InspectorMessage, { type: 'page-snapshot' }>,
    from: string,
    origins: FrameOrigins | null,
    width: number | null,
  ): void {
    const page = origins && from === origins.app ? pagePath(msg.url, from) : null;
    if (!this.on || !page || !width || this.appUp === false || !this.keeping.has(frameId)) return;
    const status = typeof msg.status === 'number' ? { status: msg.status } : {};
    const body = JSON.stringify({ page, width, html: msg.html, scrollY: msg.scrollY, ...status });
    const pending = { body, downs: this.downs, load: this.loads.get(frameId) ?? 0 };
    const wait = saveWait(this.lastSaved.get(frameId), this.now());
    if (wait > 0) this.sendLater(frameId, pending, wait);
    else this.send(frameId, pending);
  }

  /** Nothing has changed since it was taken: the app hasn't gone down, nor the screen left the app or loaded again. */
  private steady(frameId: string, p: Pending): boolean {
    const sameLoad = (this.loads.get(frameId) ?? 0) === p.load;
    return sameLoad && p.downs === this.downs && this.appUp !== false && this.keeping.has(frameId);
  }

  /** Hold it, through the hold and the app's check (`release`). */
  private send(frameId: string, pending: Pending): void {
    this.lastSaved.set(frameId, this.now());
    setTimeout(() => void this.release(frameId, pending), this.hold);
  }

  /**
   * Send the screen's newest once `wait` has passed, unless the screen has stopped keeping them (it left the app),
   * loaded its page again (a newer load's snapshot replaces it), or the app went down meanwhile.
   */
  private sendLater(frameId: string, pending: Pending, wait: number): void {
    const already = this.waitingToSend.has(frameId);
    this.waitingToSend.set(frameId, pending);
    if (already) return;
    setTimeout(() => {
      const next = this.waitingToSend.get(frameId);
      this.waitingToSend.delete(frameId);
      if (next && this.steady(frameId, next)) this.send(frameId, next);
    }, wait);
  }

  /** Send a held snapshot on, unless anything changed while it was held (`steady`) or the server says the app is down. */
  private async release(frameId: string, pending: Pending): Promise<void> {
    const steady = () => this.steady(frameId, pending);
    if (!steady()) return;
    const up = await this.fetchFn(APP)
      .then((res) => res.json())
      .then((status: { up?: unknown }) => status?.up === true)
      .catch(() => false);
    if (!up) this.setAppUp(false);
    if (!up || !steady()) return;
    this.put(pending.body);
  }

  private put(body: string): void {
    this.fetchFn(LIST, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: unknown) => {
        const [info] = parseSnapshotList({ snapshots: [body] }).snapshots;
        if (!info) return;
        this.keep(info);
        this.changed();
        this.watchApp();
      })
      .catch(() => {});
  }

  /** Whether the app answers, as the server says. Only while someone is looking and there's something to show. */
  private watchApp(): void {
    if (this.poll || !this.listeners.size) return;
    this.poll = setInterval(this.readApp, POLL);
  }

  private readApp = (): void => {
    if (!this.on && !this.byPage.size) return;
    this.fetchFn(APP)
      .then((res) => res.json())
      .then((body: { up?: unknown }) => this.setAppUp(body?.up === true))
      .catch(() => {});
  };

  private stopWatching(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
  }

  setAppUp(up: boolean): void {
    if (up === this.appUp) return;
    if (!up) {
      this.downs++;
      this.tellKeeping('stop-snapshots');
      this.reread();
    }
    if (up && this.appUp === false) {
      this.tellKeeping('keep-snapshots');
      this.upAt = this.now();
      // Once the grace is over, screens whose live page hasn't come yet go back to it.
      if (this.grace) clearTimeout(this.grace);
      this.grace = setTimeout(() => this.changed(), LIVE_GRACE + 100);
    }
    this.appUp = up;
    this.changed();
  }

  /**
   * The list again, as screens are about to show what's in it: one deleted since the board loaded (by hand, or by
   * another canvas making room) shows as none, the screen's live state, rather than a page saying it's missing.
   */
  private reread(): void {
    this.fetchFn(LIST)
      .then((res) => res.json())
      .then((body: unknown) => {
        const { snapshots } = parseSnapshotList(body);
        this.byPage.clear();
        for (const s of snapshots) this.keep(s);
        this.changed();
      })
      .catch(() => {});
  }

  /** Pause or resume every screen told to keep snapshots: the app went down, or came back. */
  private tellKeeping(type: 'stop-snapshots' | 'keep-snapshots'): void {
    for (const send of this.keeping.values()) send({ type });
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

export const snapshotStore = new SnapshotStore();
