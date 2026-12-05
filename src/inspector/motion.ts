// Holding a page's endless motion still while its screen isn't in use. A board
// holds many screens, and a spinner or a looping video in each keeps the
// browser drawing all of them. Like a preview, it's an override that's taken
// away again: the animation keeps its place and its play state, and only what
// would never finish by itself is held, so a page still animates in as it loads.
//
// Each animation and video is held and let go on its own, and what the page's code throws there (a `play` wrapper
// that returns nothing, a `pause` that throws) stops only that one: everything else is still held, and let go.

import { attempt } from './attempt.ts';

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

/** Stop an animation, saying the rate it had, or null if it wasn't one to stop or couldn't be. */
function stop(a: Moving): number | null {
  return attempt(() => {
    if (!holdable(a)) return null;
    const rate = a.playbackRate;
    a.playbackRate = 0;
    return rate;
  }, null);
}

/** Whether a video was paused here. */
const pause = (v: Playing): boolean =>
  attempt(() => {
    if (!decorative(v)) return false;
    v.pause();
    return true;
  }, false);

/** Play a video again; a refusal (autoplay, the page's own `play`) leaves it paused. */
function resume(v: Playing): void {
  attempt(() => {
    if (!v.paused || !v.isConnected) return;
    // A promise, or nothing from an old `play` or a page's wrapper of it.
    const played = v.play() as Promise<void> | undefined;
    if (typeof played?.catch === 'function') played.catch(() => {});
  }, undefined);
}

/** Give an animation its rate back, unless the app has changed it meanwhile. */
function restart(a: Moving, rate: number): void {
  attempt(() => {
    if (a.playbackRate === 0) a.playbackRate = rate;
  }, undefined);
}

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
    const now = attempt(this.animations, [] as Moving[]);
    this.forget(new Set(now));
    for (const a of now) {
      if (this.rates.has(a)) continue;
      const rate = stop(a);
      if (rate !== null) this.rates.set(a, rate);
    }
    for (const v of attempt(this.videos, [] as Playing[])) {
      if (!this.stopped.has(v) && pause(v)) this.stopped.add(v);
    }
  }

  /** Let everything held carry on from where it stopped, unless the app has changed it meanwhile. */
  release(): void {
    for (const [a, rate] of this.rates) restart(a, rate);
    this.rates.clear();
    for (const v of this.stopped) resume(v);
    this.stopped.clear();
  }

  /** Drop animations the page has removed, so a screen held for hours doesn't keep them all. */
  private forget(now: Set<Moving>): void {
    for (const a of this.rates.keys()) if (!now.has(a)) this.rates.delete(a);
  }
}
