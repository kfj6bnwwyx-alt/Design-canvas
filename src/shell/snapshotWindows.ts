// The frames showing screens' last-seen snapshots, and which of them can be inspected (SPEC.md, "Last-seen
// snapshots"). A snapshot's page runs in a sandbox with an origin of its own, so what it says can't be told from any
// other sandboxed page's by its origin: the board goes by the window it came from, which only a frame this registry
// holds can be. A frame goes through three steps: shown, its inspector said hello and was answered, and its page
// loaded and said `ready`, when it can be inspected. One for the page, like `snapshotStore`.

import { CHANNEL } from '../shared/protocol.ts';
import { PressHold } from './pressHold.ts';
import { framesToShow } from './snapshotSwap.ts';

type Listener = () => void;

/** Where a snapshot's inspector is in starting, per screen. */
type Step = 'shown' | 'welcomed' | 'reading';

/** How long a newer snapshot is given to be read before it replaces the one on screen anyway, in ms. */
export const SWAP_WAIT = 3000;

/** A newer snapshot's frame, loading under the one on screen. */
interface Loading {
  el: HTMLIFrameElement;
  /** Gives up waiting for it (`SWAP_WAIT`). */
  timer: ReturnType<typeof setTimeout>;
  /** What to do once it's the screen's frame, said when its page was ready. */
  whenShown?: () => void;
}

export class SnapshotWindows {
  private readonly frames = new Map<string, HTMLIFrameElement>();
  private readonly loading = new Map<string, Loading>();
  private readonly steps = new WeakMap<HTMLIFrameElement, Step>();
  private readonly presses = new PressHold((frameId) => this.swapIfReady(frameId));
  /** Screens whose live page was asked to select what was picked on the snapshot: what it says is heard meanwhile. */
  private readonly handing = new Set<string>();
  /** When the board last asked each screen's snapshot for the link under a click (`followLink`). */
  private readonly asked = new Map<string, number>();
  private readonly listeners = new Set<Listener>();
  /** The screens that can be inspected, replaced whenever one changes so a render can compare it. */
  private current: Record<string, boolean> = {};
  private changes = 0;

  /**
   * A screen's snapshot frame came on the board, or (null) every one it had left it. `under` is a newer snapshot's,
   * drawn beneath the one on screen (snapshotSwap.ts).
   */
  register(frameId: string, el: HTMLIFrameElement | null, under = false): void {
    this.handing.delete(frameId);
    if (!el) {
      this.drop(frameId);
      this.frames.delete(frameId);
    } else {
      this.steps.set(el, 'shown');
      // Under one that can be read, it loads first; otherwise there is nothing to keep.
      if (under && this.isReading(frameId)) this.load(frameId, el);
      else this.show(frameId, el);
    }
    this.publish();
  }

  /** One of a screen's snapshot frames left the board. */
  release(frameId: string, el: HTMLIFrameElement): void {
    if (this.loading.get(frameId)?.el === el) this.drop(frameId);
    else if (this.frames.get(frameId) === el) {
      this.handing.delete(frameId);
      this.frames.delete(frameId);
    }
    this.publish();
  }

  /** The screen left the board: its frames, and whatever was asked of them. */
  forget(frameId: string): void {
    this.register(frameId, null);
    this.asked.delete(frameId);
    this.presses.done(frameId);
  }

  /** The addresses of the frames to show for a screen whose newest snapshot is at `latest`, the one on screen first. */
  sources(frameId: string, latest: string): string[] {
    const el = this.frames.get(frameId);
    const shown = el ? { src: el.getAttribute('src') ?? '', reading: this.isReading(frameId) } : null;
    return framesToShow(shown, this.loading.get(frameId)?.el.getAttribute('src') ?? null, latest);
  }

  /** The screen a message came from, if its window is a snapshot's frame. */
  frameOf(source: MessageEventSource | null): string | undefined {
    if (!source) return undefined;
    for (const [id, el] of this.frames) if (el.contentWindow === source) return id;
    for (const [id, { el }] of this.loading) if (el.contentWindow === source) return id;
    return undefined;
  }

  /** The screens with a snapshot's frame. */
  screens(): string[] {
    return [...this.frames.keys()];
  }

  /** The frame on screen. */
  iframe(frameId: string): HTMLIFrameElement | undefined {
    return this.frames.get(frameId);
  }

  /** Whether `source` is the newer frame still loading: nothing it says but that it's starting is heard. */
  isLoading(frameId: string, source: MessageEventSource | null): boolean {
    const next = this.loading.get(frameId);
    return !!source && next?.el.contentWindow === source;
  }

  /** Its inspector said hello: the frame to answer. */
  welcomed(frameId: string, source: MessageEventSource | null = null): HTMLIFrameElement | undefined {
    const next = this.loading.get(frameId);
    const el = next && this.isLoading(frameId, source) ? next.el : this.frames.get(frameId);
    if (el && this.steps.get(el) === 'shown') this.steps.set(el, 'welcomed');
    return el;
  }

  /**
   * Its page said `ready`: the screen can be inspected, and `then` is run for it. A newer frame's waits until it has
   * taken the place of the one on screen.
   */
  ready(frameId: string, source: MessageEventSource | null = null, then?: () => void): void {
    const next = this.loading.get(frameId);
    if (next && this.isLoading(frameId, source)) {
      if (this.steps.get(next.el) !== 'welcomed') return;
      this.steps.set(next.el, 'reading');
      next.whenShown = then;
      this.swapIfReady(frameId);
      return;
    }
    const el = this.frames.get(frameId);
    if (!el || this.steps.get(el) === 'shown') return;
    this.steps.set(el, 'reading');
    this.publish();
    then?.();
  }

  /** A press on the snapshot is on its way, or the pick it made has been heard. */
  pressStarted(frameId: string): void {
    if (this.frames.has(frameId)) this.presses.start(frameId);
  }

  pressDone(frameId: string): void {
    this.presses.done(frameId);
  }

  private show(frameId: string, el: HTMLIFrameElement): void {
    this.drop(frameId);
    this.frames.set(frameId, el);
  }

  private load(frameId: string, el: HTMLIFrameElement): void {
    this.drop(frameId);
    const timer = setTimeout(() => this.swap(frameId), SWAP_WAIT);
    this.loading.set(frameId, { el, timer });
  }

  private drop(frameId: string): void {
    clearTimeout(this.loading.get(frameId)?.timer);
    this.loading.delete(frameId);
  }

  private swapIfReady(frameId: string): void {
    const next = this.loading.get(frameId);
    if (next && this.steps.get(next.el) === 'reading' && !this.presses.held(frameId)) this.swap(frameId);
  }

  private swap(frameId: string): void {
    const next = this.loading.get(frameId);
    if (!next) return;
    this.drop(frameId);
    this.handing.delete(frameId);
    this.frames.set(frameId, next.el);
    this.publish(true);
    next.whenShown?.();
  }

  /** Its live page was asked to select what was picked here: it's heard until the snapshot goes. */
  handOver(frameId: string): void {
    if (this.frames.has(frameId)) this.handing.add(frameId);
  }

  /** Whether the live page has the pointer's say, though the snapshot can be inspected: it's taking over from it. */
  isHandingOver(frameId: string): boolean {
    return this.handing.has(frameId);
  }

  /** Whether the inspector has been answered, so what it says may be heard. */
  isWelcomed(frameId: string): boolean {
    const step = this.stepOf(frameId);
    return step === 'welcomed' || step === 'reading';
  }

  /** Whether the screen's snapshot can be inspected now. */
  isReading(frameId: string): boolean {
    return this.stepOf(frameId) === 'reading';
  }

  private stepOf(frameId: string): Step | undefined {
    const el = this.frames.get(frameId);
    return el && this.steps.get(el);
  }

  /**
   * Tells a snapshot's inspector of a press at a point of its page that it never heard (`snapshotPress.ts`). Only to the
   * window this registry holds for the screen, and only once it can be inspected: a snapshot's page has no origin to name.
   */
  press(frameId: string, x: number, y: number): void {
    if (!this.isReading(frameId)) return;
    this.pressStarted(frameId);
    this.frames.get(frameId)?.contentWindow?.postMessage({ type: 'press-at', x, y, channel: CHANNEL }, '*');
  }

  /** Tells a snapshot's inspector of a click on its screen in Interact, where the frame takes no pointer: it answers with the link at that point, if any. */
  followLink(frameId: string, x: number, y: number, now = Date.now()): void {
    if (!this.isReading(frameId)) return;
    this.asked.set(frameId, now);
    this.frames.get(frameId)?.contentWindow?.postMessage({ type: 'link-at', x, y, channel: CHANNEL }, '*');
  }

  /** Whether a `link-clicked` from this screen answers a `followLink` made within a second and a half: once, and no other is taken. */
  takeAsk(frameId: string, now = Date.now()): boolean {
    const at = this.asked.get(frameId);
    this.asked.delete(frameId);
    return at !== undefined && now - at <= 1500;
  }

  /** The screens that can be inspected. The same object until that changes. */
  reading = (): Record<string, boolean> => this.current;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** A number that moves whenever which frames to show may have. */
  version = (): number => this.changes;

  /** Tells listeners when which screens can be read changed, or (`swapped`) which frame one shows. */
  private publish(swapped = false): void {
    const next: Record<string, boolean> = {};
    for (const id of this.frames.keys()) if (this.isReading(id)) next[id] = true;
    const same =
      Object.keys(next).length === Object.keys(this.current).length &&
      Object.keys(next).every((id) => this.current[id]);
    if (same && !swapped) return;
    if (!same) this.current = next;
    this.changes++;
    for (const l of [...this.listeners]) l();
  }
}

export const snapshotWindows = new SnapshotWindows();
