// Held frames let run for a while when a held page changes from outside its loops (pageChanges.ts), so what it starts
// then still plays: a tween on a page whose animation library runs one loop for everything (GSAP's ticker), an
// animation that takes longer than the second a chain runs before it counts as a loop. Without this, late content
// fades in only when someone points at the screen, and stays invisible until then. How long, and how often, is the
// leeway's (leeway.ts), so a page that changes without end is still held nearly all the time.
//
// It stands between the idle hold (idleMotion.ts) and the page's frame controls, which it holds and lets go as asked,
// and lets go itself for a window while held.

import type { FrameControl } from './frameWrap.ts';
import { Leeway } from './leeway.ts';
import { PageChanges } from './pageChanges.ts';

/** Run `fn` in `ms`, returning what cancels it. */
export type Later = (fn: () => void, ms: number) => () => void;

export class LateFrames implements FrameControl {
  /** Whether the screen is idle and its frames are to be held. */
  private wanted = false;
  private cancelEnd: (() => void) | null = null;

  constructor(
    private readonly frames: FrameControl,
    private readonly leeway: Leeway,
    private readonly changes: { watch(on: boolean): void },
    private readonly later: Later,
  ) {}

  hold(): void {
    this.wanted = true;
    this.changes.watch(true);
    if (!this.leeway.open) this.frames.hold();
  }

  release(): void {
    this.wanted = false;
    this.changes.watch(false);
    this.stopEnd();
    this.leeway.close();
    this.frames.release();
  }

  /** The page changed from outside its loops: let them run until the window closes. */
  readonly stir = (): void => {
    if (!this.wanted) return;
    const wasOpen = this.leeway.open;
    if (this.leeway.stir() === null) return;
    if (!wasOpen) this.frames.release();
    this.endLater();
  };

  held(): boolean {
    return this.frames.held();
  }

  onChange(fn: (held: boolean) => void): void {
    this.frames.onChange(fn);
  }

  onFrame(fn: Parameters<FrameControl['onFrame']>[0]): void {
    this.frames.onFrame(fn);
  }

  frame(cb: FrameRequestCallback): number {
    return this.frames.frame(cb);
  }

  private endLater(): void {
    this.stopEnd();
    this.cancelEnd = this.later(this.end, this.leeway.left);
  }

  private readonly end = (): void => {
    this.cancelEnd = null;
    if (!this.wanted) return;
    // A timer that came a little early.
    if (this.leeway.open) this.endLater();
    else this.frames.hold();
  };

  private stopEnd(): void {
    this.cancelEnd?.();
    this.cancelEnd = null;
  }
}

const later: Later = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  return () => clearTimeout(timer);
};

/** The page's frame controls, let run for a while when the page changes while held; null with none to hold. */
export function withLeeway(frames: FrameControl | null): LateFrames | null {
  if (!frames) return null;
  const changes = new PageChanges(() => late.stir());
  const late = new LateFrames(frames, new Leeway(() => performance.now()), changes, later);
  frames.onFrame(changes.frame);
  return late;
}
