// The frames showing screens' last-seen snapshots, and which of them can be inspected (SPEC.md, "Last-seen
// snapshots"). A snapshot's page runs in a sandbox with an origin of its own, so what it says can't be told from any
// other sandboxed page's by its origin: the board goes by the window it came from, which only a frame this registry
// holds can be. A frame goes through three steps: shown, its inspector said hello and was answered, and its page
// loaded and said `ready`, when it can be inspected. One for the page, like `snapshotStore`.

import { CHANNEL } from '../shared/protocol.ts';

type Listener = () => void;

/** Where a snapshot's inspector is in starting, per screen. */
type Step = 'shown' | 'welcomed' | 'reading';

export class SnapshotWindows {
  private readonly frames = new Map<string, HTMLIFrameElement>();
  private readonly steps = new Map<string, Step>();
  /** Screens whose live page was asked to select what was picked on the snapshot: what it says is heard meanwhile. */
  private readonly handing = new Set<string>();
  /** When the board last asked each screen's snapshot for the link under a click (`followLink`). */
  private readonly asked = new Map<string, number>();
  private readonly listeners = new Set<Listener>();
  /** The screens that can be inspected, replaced whenever one changes so a render can compare it. */
  private current: Record<string, boolean> = {};

  /** A screen's snapshot frame came on the board, or (null) left it. */
  register(frameId: string, el: HTMLIFrameElement | null): void {
    this.handing.delete(frameId);
    if (!el) {
      this.frames.delete(frameId);
      this.steps.delete(frameId);
    } else {
      this.frames.set(frameId, el);
      this.steps.set(frameId, 'shown');
    }
    this.publish();
  }

  /** The screen a message came from, if its window is a snapshot's frame. */
  frameOf(source: MessageEventSource | null): string | undefined {
    if (!source) return undefined;
    for (const [id, el] of this.frames) if (el.contentWindow === source) return id;
    return undefined;
  }

  iframe(frameId: string): HTMLIFrameElement | undefined {
    return this.frames.get(frameId);
  }

  /** Its inspector said hello and was answered. */
  welcomed(frameId: string): void {
    if (this.steps.get(frameId) === 'shown') this.steps.set(frameId, 'welcomed');
  }

  /** Its page said `ready`: the screen can be inspected. */
  ready(frameId: string): void {
    if (this.steps.get(frameId) !== 'welcomed') return;
    this.steps.set(frameId, 'reading');
    this.publish();
  }

  /** The live page was asked to select what was picked here: it's heard until the snapshot goes. */
  handOver(frameId: string): void {
    if (this.frames.has(frameId)) this.handing.add(frameId);
  }

  /** Whether the live page has the pointer's say, though the snapshot can be inspected: it's taking over from it. */
  isHandingOver(frameId: string): boolean {
    return this.handing.has(frameId);
  }

  /** Whether the inspector has been answered, so what it says may be heard. */
  isWelcomed(frameId: string): boolean {
    const step = this.steps.get(frameId);
    return step === 'welcomed' || step === 'reading';
  }

  /** Whether the screen's snapshot can be inspected now. */
  isReading(frameId: string): boolean {
    return this.steps.get(frameId) === 'reading';
  }

  /**
   * Tells a snapshot's inspector of a press at a point of its page that it never heard (`snapshotPress.ts`). Only to the
   * window this registry holds for the screen, and only once it can be inspected: a snapshot's page has no origin to name.
   */
  press(frameId: string, x: number, y: number): void {
    if (this.steps.get(frameId) !== 'reading') return;
    this.frames.get(frameId)?.contentWindow?.postMessage({ type: 'press-at', x, y, channel: CHANNEL }, '*');
  }

  /** Tells a snapshot's inspector of a click on its screen in Interact, where the frame takes no pointer: it answers with the link at that point, if any. */
  followLink(frameId: string, x: number, y: number, now = Date.now()): void {
    if (this.steps.get(frameId) !== 'reading') return;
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

  private publish(): void {
    const next: Record<string, boolean> = {};
    for (const [id, step] of this.steps) if (step === 'reading') next[id] = true;
    const same =
      Object.keys(next).length === Object.keys(this.current).length &&
      Object.keys(next).every((id) => this.current[id]);
    if (same) return;
    this.current = next;
    for (const l of [...this.listeners]) l();
  }
}

export const snapshotWindows = new SnapshotWindows();
