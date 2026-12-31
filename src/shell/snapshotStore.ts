// The board's last-seen snapshots, as the shell knows them (SPEC.md, "Last-seen snapshots"): which pages have one, at
// which width, whether the app is answering, and sending a screen's new one to the server. One for the page, like the
// shortcut gate: the inspector's messages save through it, and each screen reads its own part. Once the app is down,
// the screens it told to keep snapshots are told to stop, and nothing they send is saved, since a page left open after
// its dev server stopped shows a broken state, not the app; once it's back they're told to keep them again.

import { NO_PRIVATE_SETTING, type PrivateSetting } from '../shared/privateSelectors.ts';
import type { InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { type SnapshotInfo, snapshotMatch } from '../shared/snapshots.ts';
import { type FrameOrigins, pagePath } from './frameOrigins.ts';
import { checked } from './leaveOutStore.ts';
import { sharpener, sharpKey } from './restingSharpen.ts';
import { SnapshotChanges } from './snapshotChanges.ts';
import { snapshotDelay } from './snapshotDelay.ts';
import { LIVE_GRACE, parseSnapshotList, SAVE_GAP, saveWait } from './snapshots.ts';

const LIST = '/__canvas/api/snapshots';
const APP = '/__canvas/api/app';
/**
 * How long a snapshot is held before it's sent on. A page can turn to its error state in the seconds before the board
 * sees the app is down (it asks every `POLL`); a snapshot taken then is dropped if the app went down while it was held.
 */
const HOLD = 5000;
/** How long a screen asked for a snapshot now is given to send it, and the server to keep it (`takeNow`). */
const ASK_WAIT = 3000;
/** How often to ask whether the app is up, while snapshots are kept or there's one that could be shown. */
const POLL = 2000;

/** What one screen needs to know. The same object until something in it changes, so a screen redraws only then. */
interface FrameSnapshot {
  snapshot: SnapshotInfo | null;
  appUp: boolean | null;
  upAt: number | null;
}

type Fetch = typeof fetch;

/** A snapshot on its way: what's sent, and what must not have changed meanwhile for it still to be sent. */
interface Pending {
  body: string;
  downs: number;
  /** The screen's load it was taken in (`loads`). */
  load: number;
  /** The screen's time on the board it was taken in (`lives`). */
  life: number;
  /** It carries the status its own load got, so the server can judge it by that, whatever loaded since. */
  ownStatus: boolean;
}

export class SnapshotStore {
  private loaded = false;
  /** The server's list has come. */
  private listed = false;
  private on = false;
  /** By page and width (`snapshotMatch`). */
  private readonly byPage = new Map<string, SnapshotInfo>();
  /** When the last snapshot each screen actually sent went into its hold: the next may go 20 s after. */
  private readonly lastSaved = new Map<string, number>();
  /**
   * The newest snapshot of each screen not yet in its hold, sent once it may be: the inspector sends a page once, so
   * one dropped would leave the old snapshot until the page changed again. A newer one replaces it.
   */
  private readonly next = new Map<string, Pending>();
  /** Each screen's snapshot in its hold: one at a time, which nothing newer replaces, so a reloading screen still sends. */
  private readonly holding = new Map<string, Pending>();
  /** Screens waiting for their 20 s to pass. */
  private readonly pumps = new Map<string, ReturnType<typeof setTimeout>>();
  /**
   * How many times each screen's page has loaded (`pageReady`): a snapshot that doesn't carry its own load's status is
   * dropped once its screen loads a new document, as the server could only judge it by the later load.
   */
  private readonly loads = new Map<string, number>();
  /** When each screen was first told to keep them: one with none sent 20 s after is overdue (`keepMessage`). */
  private readonly firstKept = new Map<string, number>();
  /** How many times each screen was taken off the board: what it had on its way is never sent. */
  private readonly lives = new Map<string, number>();
  /** Screens whose page was ready before the list came: told once it has. */
  private readonly waiting = new Map<string, () => void>();
  /** Screens told to keep snapshots, and how to tell them to stop. */
  private readonly keeping = new Map<string, (msg: ShellMessage) => void>();
  private appUp: boolean | null = null;
  /** What the project leaves out of its snapshots (`.canvas/private.json`). */
  private leaveOut: PrivateSetting = NO_PRIVATE_SETTING;
  /** Snapshots that differ from the last of their page and width: a page changed with no reload (snapshotChanges.ts). */
  readonly changes: SnapshotChanges;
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
  ) {
    this.changes = new SnapshotChanges(now);
  }

  /** Read the list from the server, once. */
  load(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    this.loaded = true;
    return this.fetchFn(LIST)
      .then((res) => res.json())
      .then((body: unknown) => {
        const { on, snapshots, leaveOut } = parseSnapshotList(body);
        this.on = on;
        this.leaveOut = checked(leaveOut);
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
    if (kept && kept.takenAt > s.takenAt) return;
    this.byPage.set(match, s);
    const copy = { sharp: s.sharp === true, wasSharp: kept?.sharp === true, now: this.now() };
    sharpener.kept(sharpKey(s.page, s.width), copy);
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
    this.letGoIfUntrue(frameId);
    if (!origins || from !== origins.app) {
      this.keeping.delete(frameId);
      return;
    }
    const tell = () => {
      this.keeping.set(frameId, send);
      if (!this.firstKept.has(frameId)) this.firstKept.set(frameId, this.now());
      // While what the project leaves out can't be read nothing is kept, so it isn't told to until it can be.
      if (!this.leaveOut.problem) send(this.keepMessage(frameId));
    };
    if (this.listed) {
      if (this.on) tell();
      return;
    }
    this.waiting.set(frameId, tell);
    void this.load();
  }

  /**
   * Keep them, putting each off by the screen's own moment, shorter once it has sent none for 20 s (since it was first
   * kept or last sent one): a screen reloading every few seconds can't wait the whole spread before it reloads again.
   */
  private keepMessage(frameId: string): ShellMessage {
    const since = this.lastSaved.get(frameId) ?? this.firstKept.get(frameId) ?? this.now();
    const { selectors } = this.leaveOut;
    const delay = snapshotDelay(frameId, this.now() - since >= SAVE_GAP);
    const zoom = sharpener.zoomFor(frameId);
    return {
      type: 'keep-snapshots',
      delay,
      ...(selectors.length > 0 && { leaveOut: selectors }),
      ...(zoom > 1 && { zoom }),
    };
  }

  /** Why the project's setting of what to leave out can't be used, or null: nothing is kept meanwhile. */
  problem = (): string | null => (this.on ? this.leaveOut.problem : null);

  /** Why the server wouldn't keep a page that still had what is private in it, for the person; null once it keeps one. */
  refused = (): string | null => this.refusal;
  private refusal: string | null = null;

  /** The project's setting changed: read it and the list again, which has lost what may hold what it now names. */
  settingChanged(): Promise<void> {
    return this.reread();
  }

  /** Take the setting as the server has it, and tell the screens that keep snapshots when it differs. */
  private setLeaveOut(next: PrivateSetting): void {
    const before = this.leaveOut;
    this.leaveOut = checked(next);
    if (JSON.stringify(this.leaveOut) === JSON.stringify(before)) return;
    // What is on its way was written out under the old one: the server would refuse it, and the next needn't wait for it.
    this.next.clear();
    this.holding.clear();
    if (this.appUp === false || this.leaveOut.problem) return;
    this.tellKeeping('keep-snapshots');
    // What was sent meanwhile was let go, and a page sends nothing twice unless it's asked to.
    if (before.problem) this.tellKeeping('snapshot-again');
  }

  /** A screen was taken off the board: what it had on its way isn't sent, though it comes back (undo). */
  screenGone(frameId: string): void {
    this.setShowing(frameId, false);
    this.keeping.delete(frameId);
    this.waiting.delete(frameId);
    this.next.delete(frameId);
    this.lives.set(frameId, (this.lives.get(frameId) ?? 0) + 1);
    this.letGoIfUntrue(frameId);
  }

  /** The screen left the board for good, as far as is known: brought back by undo, it starts as a new one would. */
  forget(frameId: string): void {
    this.screenGone(frameId);
    clearTimeout(this.pumps.get(frameId));
    this.asked.get(frameId)?.(false);
    // Not `lives`, which only has to differ from what's still on its way.
    for (const of of [this.pumps, this.lastSaved, this.firstKept, this.loads]) of.delete(frameId);
  }

  /** End the hold of a snapshot that won't be sent now, so the screen's next needn't wait it out. */
  private letGoIfUntrue(frameId: string): void {
    const held = this.holding.get(frameId);
    if (!held || this.steady(frameId, held)) return;
    this.holding.delete(frameId);
    this.pump(frameId);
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
    if (!this.on || !page || !width || !this.mayKeep(frameId)) return;
    // Pictures drawn sharper aren't the page having changed.
    if (sharpener.zoomFor(frameId) > 1) this.changes.forget(page, width);
    this.changes.note(page, width, msg.html);
    const status = typeof msg.status === 'number' ? { status: msg.status } : {};
    const { html, scrollY, leftOut, elements, faces } = msg;
    const sharp = sharpener.zoomFor(frameId) > 1 && { sharp: true };
    const body = JSON.stringify({
      page,
      width,
      html,
      scrollY,
      ...status,
      ...(leftOut && { leftOut }),
      elements,
      faces,
      ...sharp,
    });
    const pending: Pending = {
      body,
      downs: this.downs,
      load: this.loads.get(frameId) ?? 0,
      life: this.lives.get(frameId) ?? 0,
      ownStatus: typeof msg.status === 'number',
    };
    const asked = msg.fresh ? this.asked.get(frameId) : undefined;
    if (asked) {
      // Asked for, so sent at once: Claude is waiting, and the hold is for the usual ones that nobody asked for.
      this.asked.delete(frameId);
      void this.sendAsked(frameId, pending, asked);
      return;
    }
    this.next.set(frameId, pending);
    this.pump(frameId);
  }

  /** Whether what this screen sends may be kept: it was told to, the app isn't down and the project's setting reads right. */
  private mayKeep(frameId: string): boolean {
    return this.appUp !== false && !this.leaveOut.problem && this.keeping.has(frameId);
  }

  /** Screens asked for a snapshot now (`takeNow`), each waiting for it to be kept. */
  private readonly asked = new Map<string, (kept: boolean) => void>();

  /**
   * Ask a screen's live page for a snapshot now and say whether it was kept, within `wait`: false for a screen that isn't
   * keeping them (not the app's page, the app down, a board that keeps none) or whose page declines or is slow.
   */
  takeNow(frameId: string, wait = ASK_WAIT): Promise<boolean> {
    const send = this.keeping.get(frameId);
    if (!this.on || this.appUp === false || !send) return Promise.resolve(false);
    this.asked.get(frameId)?.(false);
    return new Promise<boolean>((resolve) => {
      const done = (kept: boolean) => {
        clearTimeout(timer);
        if (this.asked.get(frameId) === done) this.asked.delete(frameId);
        resolve(kept);
      };
      const timer = setTimeout(() => done(false), wait);
      this.asked.set(frameId, done);
      send({ type: 'snapshot-now' });
    });
  }

  private async sendAsked(frameId: string, pending: Pending, done: (kept: boolean) => void): Promise<void> {
    const kept = (await this.confirmed(frameId, pending)) && (await this.put(pending.body));
    if (kept) this.lastSaved.set(frameId, this.now());
    done(kept);
  }

  /**
   * Nothing has changed since it was taken that would make it untrue: the app hasn't gone down, the screen is still on
   * the board and in the app, and, for one that doesn't carry its own load's status, the screen hasn't loaded again
   * (with it, the server judges it by that status, whatever loaded since).
   */
  private steady(frameId: string, p: Pending): boolean {
    const sameLoad = p.ownStatus || (this.loads.get(frameId) ?? 0) === p.load;
    const sameLife = (this.lives.get(frameId) ?? 0) === p.life;
    return sameLoad && sameLife && p.downs === this.downs && this.appUp !== false && this.keeping.has(frameId);
  }

  /**
   * Move the screen's newest into its hold once it may go: none is in its hold, and 20 s have passed since the last
   * one sent went into its own (`saveWait`). Otherwise try again once they have, or once the hold is over.
   */
  private pump(frameId: string): void {
    if (this.holding.has(frameId) || this.pumps.has(frameId) || !this.next.has(frameId)) return;
    const wait = saveWait(this.lastSaved.get(frameId), this.now());
    if (wait > 0) {
      const timer = setTimeout(() => {
        this.pumps.delete(frameId);
        this.pump(frameId);
      }, wait);
      this.pumps.set(frameId, timer);
      return;
    }
    const pending = this.next.get(frameId) as Pending;
    this.next.delete(frameId);
    if (this.steady(frameId, pending)) this.holdThenSend(frameId, pending);
  }

  /**
   * Hold it, so a page that breaks in the seconds before the board sees the app go down isn't kept, then send it
   * (`release`). Only one sent counts toward the 20 s, from when it went into its hold.
   */
  private holdThenSend(frameId: string, pending: Pending): void {
    const heldAt = this.now();
    this.holding.set(frameId, pending);
    setTimeout(async () => {
      if (this.holding.get(frameId) !== pending) return; // Let go already (`letGoIfUntrue`).
      if (await this.release(frameId, pending)) this.lastSaved.set(frameId, heldAt);
      // Let go while the app was being asked, a newer one may be in its hold now.
      if (this.holding.get(frameId) !== pending) return;
      this.holding.delete(frameId);
      this.pump(frameId);
    }, this.hold);
  }

  /** Send a held snapshot on, unless anything changed while it was held (`steady`) or the server says the app is down. */
  private async release(frameId: string, pending: Pending): Promise<boolean> {
    if (!(await this.confirmed(frameId, pending))) return false;
    void this.put(pending.body);
    return true;
  }

  /** Whether it may go: nothing changed since it was taken, and the server says the app is up. */
  private async confirmed(frameId: string, pending: Pending): Promise<boolean> {
    const steady = () => this.steady(frameId, pending);
    if (!steady()) return false;
    const up = await this.fetchFn(APP)
      .then((res) => res.json())
      .then((status: { up?: unknown }) => status?.up === true)
      .catch(() => false);
    if (!up) this.setAppUp(false);
    return up && steady();
  }

  /** Keep it on the server; whether it was kept. */
  private put(body: string): Promise<boolean> {
    return this.fetchFn(LIST, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body,
    })
      .then((res) => this.answered(res, body))
      .then((body: unknown) => {
        const [info] = parseSnapshotList({ snapshots: [body] }).snapshots;
        if (!info) return false;
        this.keep(info);
        this.changed();
        this.watchApp();
        return true;
      })
      .catch(() => false);
  }

  /** What the server said to a snapshot. One it refuses for what is private in it is told, not only left out. */
  private async answered(res: Response, sent: string): Promise<unknown> {
    const before = this.refusal;
    if (res.ok) this.refusal = null;
    else if (res.status === 422) {
      const { page } = JSON.parse(sent) as { page: string };
      this.refusal = `No last-seen page is kept of ${page}: it still has what it marks private in it.`;
    }
    if (this.refusal !== before) this.changed();
    return res.ok ? res.json() : null;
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

  /** When the app last came back after being down, or null: what a snapshot older than that stood for may have changed. */
  cameBackAt(): number | null {
    return this.upAt;
  }

  /** Called once, the next time the app comes back after being down. */
  whenBack(fn: () => void): void {
    this.back.push(fn);
  }

  private back: Array<() => void> = [];

  /** Whether the app answers, as far as is known (not known counts as up). */
  isAppUp(): boolean {
    return this.appUp !== false;
  }

  setAppUp(up: boolean): void {
    if (up === this.appUp) return;
    if (!up) {
      this.downs++;
      this.tellKeeping('stop-snapshots');
      void this.reread();
    }
    if (up && this.appUp === false) {
      if (!this.leaveOut.problem) this.tellKeeping('keep-snapshots');
      this.upAt = this.now();
      for (const fn of this.back.splice(0)) fn();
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
  private reread(): Promise<void> {
    return this.fetchFn(LIST)
      .then((res) => res.json())
      .then((body: unknown) => {
        const { snapshots, leaveOut } = parseSnapshotList(body);
        this.byPage.clear();
        for (const s of snapshots) this.keep(s);
        this.setLeaveOut(leaveOut);
        this.changed();
      })
      .catch(() => {});
  }

  /** Pause or resume every screen told to keep snapshots: the app went down, or came back. */
  private tellKeeping(type: 'stop-snapshots' | 'keep-snapshots' | 'snapshot-again'): void {
    for (const [frameId, send] of this.keeping) send(type === 'keep-snapshots' ? this.keepMessage(frameId) : { type });
  }

  /** Screens showing their snapshot over their page now, as each tells it (`SnapshotView`). */
  private readonly showing = new Set<string>();

  /** A screen says whether it shows its snapshot: its page's own state, a dialog open in it, isn't what's seen then. */
  setShowing(frameId: string, on: boolean): void {
    if (this.showing.has(frameId) === on) return;
    if (on) this.showing.add(frameId);
    else this.showing.delete(frameId);
    this.shownKey = [...this.showing].sort().join('\n');
    this.changed();
  }

  /** Whether a screen's snapshot lies over its page: what was picked in the page isn't what's seen then. */
  covers(frameId: string): boolean {
    return this.showing.has(frameId);
  }

  /** Which screens show a snapshot, as one string that stays the same until the set changes. */
  shownKey = '';

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

export const snapshotStore = new SnapshotStore();
