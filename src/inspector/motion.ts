// Holding a page's endless motion still while its screen isn't in use. A board
// holds many screens, and a spinner or a looping video in each keeps the
// browser drawing all of them. Like a preview, it's an override that's taken
// away again: the animation keeps its place and its play state, and only what
// would never finish by itself is held, so a page still animates in as it loads.

/** The parts of an animation this needs, so a test can stand one in. */
export interface Moving {
  playState: string;
  playbackRate: number;
  effect: { getComputedTiming(): { endTime?: unknown } } | null;
}

/** The parts of a video this needs. */
export interface Playing {
  paused: boolean;
  muted: boolean;
  loop: boolean;
  isConnected: boolean;
  pause(): void;
  play(): Promise<void>;
}

const endless = (a: Moving) => a.effect?.getComputedTiming().endTime === Number.POSITIVE_INFINITY;

/** Running, never ending, and not already stopped by the app or by us. */
const holdable = (a: Moving) => a.playState === 'running' && a.playbackRate !== 0 && endless(a);

/** A looping video with no sound is decoration; one with sound was started by someone, and is left alone. */
const decorative = (v: Playing) => !v.paused && v.muted && v.loop;

export class MotionHold {
  /** Each held animation's rate before. Its rate is what's changed: pausing it would cut it off from the app's own `animation-play-state`. */
  private readonly rates = new Map<Moving, number>();
  private readonly stopped = new Set<Playing>();

  constructor(
    private readonly animations: () => Moving[] = () => document.getAnimations(),
    private readonly videos: () => Playing[] = () => [...document.querySelectorAll('video')],
  ) {}

  /** Whether anything is being held now. */
  get holding(): boolean {
    return this.rates.size > 0 || this.stopped.size > 0;
  }

  /** Hold what's moving now. Safe to call again, which catches motion that started since. */
  hold(): void {
    const now = this.animations();
    this.forget(new Set(now));
    for (const a of now) {
      if (this.rates.has(a) || !holdable(a)) continue;
      this.rates.set(a, a.playbackRate);
      a.playbackRate = 0;
    }
    for (const v of this.videos()) {
      if (this.stopped.has(v) || !decorative(v)) continue;
      this.stopped.add(v);
      v.pause();
    }
  }

  /** Let everything held carry on from where it stopped, unless the app has changed it meanwhile. */
  release(): void {
    for (const [a, rate] of this.rates) if (a.playbackRate === 0) a.playbackRate = rate;
    this.rates.clear();
    for (const v of this.stopped) if (v.paused && v.isConnected) v.play().catch(() => {});
    this.stopped.clear();
  }

  /** Drop animations the page has removed, so a screen held for hours doesn't keep them all. */
  private forget(now: Set<Moving>): void {
    for (const a of this.rates.keys()) if (!now.has(a)) this.rates.delete(a);
  }
}
