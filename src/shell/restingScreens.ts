// Which screens are resting, as the shell keeps it: a resting screen has no live page and stands as its last-seen
// snapshot (resting.ts says which may); a waking one has a live page loading under that snapshot, which stays until the
// page has said it's ready, so nothing blinks or moves. Only view state: it is never saved, and undo, the saved board
// and a published board know nothing of it. One for the page, like `heldScreens`.

import type { ShellMessage } from '../shared/protocol.ts';

type Listener = () => void;

/** `resting`: no live page. `waking`: its live page is loading, and the snapshot is still shown. */
type RestingState = 'resting' | 'waking';

/** How long a screen waking is let take before it's taken as live whether or not its page said so, in ms. */
export const WAKE_GRACE = 10_000;
/** How many messages for a resting screen's page are kept to send once it's live. */
const QUEUE_MAX = 20;

/** What's said to a page that is only there once it's live: anything that reads or changes the page itself. */
const NEEDS_PAGE: ReadonlySet<ShellMessage['type']> = new Set<ShellMessage['type']>([
  'set-style',
  'reset',
  'measure',
  'read-matches',
  'read-tokens',
  'probe-classes',
  'select',
  'select-parent',
  'select-child',
  'describe',
  'describe-at',
  'working',
  'read-tree',
]);

/** Whether a message to a screen's page needs the page, so a resting screen is woken to take it (the rest are told again when it loads). */
export const needsLivePage = (msg: ShellMessage): boolean => NEEDS_PAGE.has(msg.type);

export class RestingScreens {
  private readonly states = new Map<string, RestingState>();
  /** When each screen's live page last loaded, and so its snapshot must be newer than. */
  private readonly loaded = new Map<string, number>();
  /** When each screen was last woken: waking is using, whatever woke it, so it isn't put back to rest straight away. */
  private readonly woke = new Map<string, number>();
  /** Screens whose page may have changed since it loaded, by someone using it in Interact. */
  private readonly touchedSet = new Set<string>();
  /** When each screen on the board was last used (useResting.ts). */
  readonly lastUsed = new Map<string, number>();
  private readonly queues = new Map<string, ShellMessage[]>();
  private readonly waiters = new Map<string, Array<() => void>>();
  private readonly graces = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<Listener>();
  /** What a render compares: replaced whenever a screen's state changes. */
  private current: Readonly<Record<string, RestingState>> = {};
  /** When a live screen's page was last loaded again by itself (a reload from the dev server): snapshots older than it are of old code. */
  private staleAt: number | null = null;
  /** Turned off: nothing rests (the View menu's *Keep every screen live*). */
  private off = false;

  constructor(private readonly now: () => number = Date.now) {}

  state(frameId: string): RestingState | undefined {
    return this.states.get(frameId);
  }

  /** Whether the screen has no live page now. */
  isResting(frameId: string): boolean {
    return this.states.get(frameId) === 'resting';
  }

  /** Whether the screen stands as its snapshot, resting or on its way back. */
  showsSnapshot(frameId: string): boolean {
    return this.states.has(frameId);
  }

  /** Every screen's state, the same object until one changes. */
  all = (): Readonly<Record<string, RestingState>> => this.current;

  isOff(): boolean {
    return this.off;
  }

  /** Nothing rests while it's off, and every screen resting comes back. */
  setOff(off: boolean): void {
    this.off = off;
    if (off) for (const id of [...this.states.keys()]) this.wake(id);
  }

  /**
   * Put these screens to rest, unless resting is off. Those already resting or waking are left as they are. Returns the
   * screens that now have no live page, which is all anyone may take as gone: a screen left live is still there.
   */
  rest(frameIds: readonly string[]): string[] {
    if (this.off) return [];
    const rested = frameIds.filter((id) => !this.states.has(id));
    for (const id of rested) this.states.set(id, 'resting');
    if (rested.length > 0) this.publish();
    return rested;
  }

  /** Whether the screen's page is loading under its snapshot, woken. */
  isWaking(frameId: string): boolean {
    return this.states.get(frameId) === 'waking';
  }

  /** Bring a resting screen back: its live page loads, under the snapshot. */
  wake(frameId: string, refresh = false): void {
    if (this.states.get(frameId) !== 'resting') return;
    this.states.set(frameId, 'waking');
    // Waking only to take a new snapshot isn't use, so the screen rests again as soon as it has one.
    if (!refresh) this.woke.set(frameId, this.now());
    this.graces.set(
      frameId,
      setTimeout(() => this.settle(frameId), WAKE_GRACE),
    );
    this.publish();
  }

  /** The screen's live page said it's ready: it's live, and the snapshot goes. */
  pageLoaded(frameId: string): void {
    // A live page loaded again with nobody having used it: the dev server reloaded it, so the code changed.
    if (!this.states.has(frameId) && this.loaded.has(frameId) && !this.touchedSet.has(frameId))
      this.staleAt = this.now();
    this.loaded.set(frameId, this.now());
    this.touchedSet.delete(frameId);
    this.settle(frameId);
  }

  /** When the screen was last woken, if it has been; not for a wake only to take a new snapshot. */
  wokeAt(frameId: string): number | null {
    return this.woke.get(frameId) ?? null;
  }

  /** When the app's code last changed under live screens (see `staleAt`), or null. */
  staleSince(): number | null {
    return this.staleAt;
  }

  /** When the screen's live page last loaded, if it has. */
  loadedAt(frameId: string): number | null {
    return this.loaded.get(frameId) ?? null;
  }

  /** Someone used the screen in Interact: its page can't be told from its snapshot any more, until it loads again. */
  touched(frameId: string): void {
    this.touchedSet.add(frameId);
  }

  isTouched(frameId: string): boolean {
    return this.touchedSet.has(frameId);
  }

  /** A screen's page needs the live page for this message: keep it to say once it's loaded. */
  queue(frameId: string, msg: ShellMessage): void {
    const q = this.queues.get(frameId) ?? [];
    this.queues.set(frameId, [...q, msg].slice(-QUEUE_MAX));
  }

  /** What was kept for a screen, once, in the order it came. */
  take(frameId: string): ShellMessage[] {
    const q = this.queues.get(frameId) ?? [];
    this.queues.delete(frameId);
    return q;
  }

  /** Wakes the screen if it's resting, and resolves once its live page is there (or after `WAKE_GRACE`). */
  whenLive(frameId: string): Promise<void> {
    if (!this.states.has(frameId)) return Promise.resolve();
    this.wake(frameId);
    return new Promise((resolve) => {
      this.waiters.set(frameId, [...(this.waiters.get(frameId) ?? []), resolve]);
    });
  }

  /** The screen left the board. */
  forget(frameId: string): void {
    this.settle(frameId, true);
    this.loaded.delete(frameId);
    this.woke.delete(frameId);
    this.touchedSet.delete(frameId);
    this.queues.delete(frameId);
    this.lastUsed.delete(frameId);
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Ends a waking: the live page is there (or the screen is gone, with `all`), and those waiting for it are told. */
  private settle(frameId: string, all = false): void {
    clearTimeout(this.graces.get(frameId));
    this.graces.delete(frameId);
    const waiting = this.waiters.get(frameId);
    this.waiters.delete(frameId);
    const had = this.states.get(frameId);
    if (had === 'waking' || (all && had)) {
      this.states.delete(frameId);
      this.publish();
    }
    for (const w of waiting ?? []) w();
  }

  private publish(): void {
    this.current = Object.fromEntries(this.states);
    for (const l of [...this.listeners]) l();
  }
}

/** The shell's own. */
export const restingScreens = new RestingScreens();
